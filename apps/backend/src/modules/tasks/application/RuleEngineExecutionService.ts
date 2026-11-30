import { EventTeamManagementError } from "../../teams/application/EventTeamService.js";
import type { EventTeamService } from "../../teams/application/EventTeamService.js";
import type { TeamRepository } from "../../teams/domain/team.types.js";
import type { EventRepository } from "../../events/domain/event.types.js";
import type { RuleEngineService } from "../../rules/application/RuleEngineService.js";
import type { TransactionRunner } from "../../../shared/domain/transaction.types.js";
import type {
  ApplyRulesOptions,
  AuditService,
  ExecutionResult,
  RuleApplicationRepository,
  RuleTaskTemplateRepository,
  TaskRepository,
} from "../domain/task.types.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const shortageAlertPattern = /^Faltam \d+ equipe\(s\) de (.+) para o evento$/;
const OPEN_TASK_STATUSES = new Set(["PENDENTE", "EM_ANDAMENTO"]);

type RuleMatch = Awaited<ReturnType<RuleEngineService["evaluate"]>>[number];
type TeamAllocation = { assignedTeamIds: Set<string>; allocationOrder: string[] };

export class RuleEngineExecutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleEngineExecutionError";
  }
}

// O coração da Parte 2 do motor de regras: transforma as correspondências puras geradas por RuleEngineService.evaluate()
// (Parte 1, não reimplementada aqui) em Tasks e atribuições de Team concretas para um Event.
export class RuleEngineExecutionService {
  constructor(
    private readonly ruleEngine: RuleEngineService,
    private readonly events: EventRepository,
    private readonly teams: TeamRepository,
    private readonly eventTeamService: EventTeamService,
    private readonly tasks: TaskRepository,
    private readonly ruleApplications: RuleApplicationRepository,
    private readonly ruleTaskTemplates: RuleTaskTemplateRepository,
    private readonly audit: AuditService,
    private readonly transactions: TransactionRunner,
  ) {}

  async applyRules(eventId: string, actorId: string, options: ApplyRulesOptions = {}): Promise<ExecutionResult> {
    const event = await this.events.findById(eventId);
    if (!event) throw new RuleEngineExecutionError("Evento não encontrado");

    // Reprocessamento forçado: remove o marcador de idempotência só desta regra para ela rodar de novo.
    if (options.forceRuleId) {
      await this.ruleApplications.remove(eventId, options.forceRuleId);
    }

    const contractedServiceIds = event.services.map((service) => service.serviceId);
    const matches = await this.ruleEngine.evaluate({ serviceType: event.serviceType, guestsCount: event.guestsCount }, contractedServiceIds);

    const result: ExecutionResult = { tasksCreated: 0, tasksSkipped: 0, teamsAutoAssigned: 0, alertsGenerated: 0 };

    for (const match of matches) {
      // Proteção de idempotência (decisão 2): uma regra é processada uma única vez por evento.
      const alreadyApplied = await this.ruleApplications.findByEventAndRule(eventId, match.rule.id);
      if (alreadyApplied) continue;

      // Atomicidade: todas as gravações de uma mesma aplicação de regra (atribuições de equipe, tarefas geradas e
      // o marcador final de idempotência) são confirmadas ou desfeitas juntas. Sem isso, uma falha entre
      // gravações (ex.: depois de criar uma Task, mas antes do registro de RuleApplication) deixaria a regra
      // parecendo "ainda não aplicada" na próxima execução, duplicando tarefas e atribuições.
      await this.transactions.run((tx) => this.applyMatch({ event, match, actorId, tx, result }));
    }

    return result;
  }

  // Todas as gravações de uma aplicação de regra rodam dentro da transação recebida aqui (ver applyRules).
  private async applyMatch(context: {
    event: { id: string; eventDate: Date };
    match: RuleMatch;
    actorId: string;
    tx: unknown;
    result: ExecutionResult;
  }) {
    const { event, match, actorId, tx, result } = context;
    const existingTasks = await this.tasks.listAllByEventId(event.id);
    // A ordem de alocação é mantida (listTeamsByEvent é ordenado por assignedAt) como critério de desempate do ADR 0010.
    const allocationOrder = (await this.eventTeamService.listTeamsByEvent(event.id)).map((assignment) => assignment.teamId);
    const openTasksByTeam = countOpenTasksByTeam(existingTasks);
    const allocation: TeamAllocation = { assignedTeamIds: new Set(allocationOrder), allocationOrder };

    for (const requirement of match.resourceRequirements) {
      const remaining = await this.autoAssignTeams({ eventId: event.id, ruleId: match.rule.id, requirement, actorId, tx, allocation, result });
      if (remaining > 0) {
        await this.ensureShortageAlert({ eventId: event.id, ruleId: match.rule.id, specialty: requirement.specialty, remaining, actorId, tx, existingTasks, result });
      }
    }

    await this.generateTemplateTasks({ event, ruleId: match.rule.id, actorId, tx, existingTasks, allocationOrder, openTasksByTeam, result });

    await this.ruleApplications.create(event.id, match.rule.id, tx);
  }

  // Atribui equipes ativas da especialidade até atingir a quantidade mínima. Retorna quantas ainda faltam.
  private async autoAssignTeams(context: {
    eventId: string;
    ruleId: string;
    requirement: RuleMatch["resourceRequirements"][number];
    actorId: string;
    tx: unknown;
    allocation: TeamAllocation;
    result: ExecutionResult;
  }) {
    const { eventId, ruleId, requirement, actorId, tx, allocation, result } = context;
    const specialtyTeams = await this.teams.list({ specialty: requirement.specialty });
    const alreadyAssignedCount = specialtyTeams.filter((team) => allocation.assignedTeamIds.has(team.id)).length;
    let remaining = requirement.minQuantity - alreadyAssignedCount;
    if (remaining <= 0) return remaining;

    const candidates = specialtyTeams.filter((team) => team.status === "ATIVA" && !allocation.assignedTeamIds.has(team.id));
    for (const candidate of candidates) {
      if (remaining <= 0) break;
      if (!(await this.tryAssignTeam(eventId, candidate.id, actorId, tx))) continue;
      allocation.assignedTeamIds.add(candidate.id);
      allocation.allocationOrder.push(candidate.id);
      remaining -= 1;
      result.teamsAutoAssigned += 1;
      await this.audit.record({
        userId: actorId,
        action: "TEAM_AUTO_ASSIGNED",
        entity: "Event",
        entityId: eventId,
        changes: { teamId: candidate.id, ruleId, specialty: requirement.specialty },
      });
    }
    return remaining;
  }

  // Conflito ou equipe que ficou indisponível no meio do laço: retorna false para tentar a próxima candidata em vez de falhar.
  private async tryAssignTeam(eventId: string, teamId: string, actorId: string, tx: unknown) {
    try {
      await this.eventTeamService.assignTeamToEvent(eventId, teamId, actorId, tx);
      return true;
    } catch (error) {
      if (error instanceof EventTeamManagementError) return false;
      throw error;
    }
  }

  // RN15: um alerta de falta por regra e especialidade; um alerta já existente conta como ignorado.
  private async ensureShortageAlert(context: {
    eventId: string;
    ruleId: string;
    specialty: string;
    remaining: number;
    actorId: string;
    tx: unknown;
    existingTasks: Array<{ sourceRuleId: string | null; title: string }>;
    result: ExecutionResult;
  }) {
    const { eventId, ruleId, specialty, remaining, actorId, tx, existingTasks, result } = context;
    const alertExists = existingTasks.some((task) => task.sourceRuleId === ruleId && shortageAlertPattern.exec(task.title)?.[1] === specialty);
    if (alertExists) {
      result.tasksSkipped += 1;
      return;
    }
    const alertTask = await this.tasks.create({
      eventId,
      title: `Faltam ${remaining} equipe(s) de ${specialty} para o evento`,
      description: null,
      dueDate: null,
      assignedTeamId: null,
      sourceRuleId: ruleId,
    }, tx);
    result.tasksCreated += 1;
    result.alertsGenerated += 1;
    await this.audit.record({
      userId: actorId,
      action: "TASK_GENERATED",
      entity: "Task",
      entityId: alertTask.id,
      changes: { eventId, ruleId, kind: "TEAM_SHORTAGE_ALERT", specialty },
    });
  }

  // Uma tarefa por template da regra (pulando títulos já gerados: chave de idempotência), com o
  // prazo relativo ao evento e, quando o template indica uma especialidade, a equipe responsável (ADR 0010).
  private async generateTemplateTasks(context: {
    event: { id: string; eventDate: Date };
    ruleId: string;
    actorId: string;
    tx: unknown;
    existingTasks: Array<{ sourceRuleId: string | null; title: string }>;
    allocationOrder: string[];
    openTasksByTeam: Map<string, number>;
    result: ExecutionResult;
  }) {
    const { event, ruleId, actorId, tx, existingTasks, allocationOrder, openTasksByTeam, result } = context;
    for (const template of await this.ruleTaskTemplates.listByRuleId(ruleId)) {
      if (existingTasks.some((task) => task.sourceRuleId === ruleId && task.title === template.title)) {
        result.tasksSkipped += 1;
        continue;
      }
      const dueDate = template.daysBeforeEvent == null ? null : new Date(event.eventDate.getTime() - template.daysBeforeEvent * MS_PER_DAY);
      const assignedTeamId = template.specialty ? await this.pickTeamForSpecialty(template.specialty, allocationOrder, openTasksByTeam) : null;
      const task = await this.tasks.create({
        eventId: event.id,
        title: template.title,
        description: template.description,
        dueDate,
        assignedTeamId,
        assignedAt: assignedTeamId ? new Date() : null,
        sourceRuleId: ruleId,
      }, tx);
      result.tasksCreated += 1;
      await this.audit.record({
        userId: actorId,
        action: "TASK_GENERATED",
        entity: "Task",
        entityId: task.id,
        changes: { eventId: event.id, ruleId, templateId: template.id, assignedTeamId },
      });
      if (assignedTeamId) await this.recordAutomaticAssignment(task.id, assignedTeamId, actorId, openTasksByTeam);
    }
  }

  private async recordAutomaticAssignment(taskId: string, teamId: string, actorId: string, openTasksByTeam: Map<string, number>) {
    openTasksByTeam.set(teamId, (openTasksByTeam.get(teamId) ?? 0) + 1);
    await this.audit.record({
      userId: actorId,
      action: "TASK_TEAM_ASSIGNED",
      entity: "Task",
      entityId: taskId,
      changes: { before: null, after: teamId, automatic: true },
    });
  }

  // ADR 0010: entre as equipes ativas da especialidade alocadas ao evento (RN17), a que tem
  // menos tarefas abertas neste evento recebe a tarefa; em caso de empate, vai para a equipe alocada primeiro.
  // Retorna null quando nenhuma está alocada (o alerta de falta, RN15, já cobre esse caso).
  private async pickTeamForSpecialty(specialty: string, allocationOrder: string[], openTasksByTeam: Map<string, number>) {
    const activeOfSpecialty = new Set(
      (await this.teams.list({ specialty: specialty as never }))
        .filter((team) => team.specialty === specialty && team.status === "ATIVA")
        .map((team) => team.id),
    );
    const candidates = allocationOrder.filter((teamId) => activeOfSpecialty.has(teamId));
    let chosen: string | null = null;
    for (const teamId of candidates) {
      if (chosen === null || (openTasksByTeam.get(teamId) ?? 0) < (openTasksByTeam.get(chosen) ?? 0)) chosen = teamId;
    }
    return chosen;
  }
}

function countOpenTasksByTeam(tasks: Array<{ assignedTeamId: string | null; status: string; deletedAt: Date | null }>) {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (!task.assignedTeamId || task.deletedAt || !OPEN_TASK_STATUSES.has(task.status)) continue;
    counts.set(task.assignedTeamId, (counts.get(task.assignedTeamId) ?? 0) + 1);
  }
  return counts;
}
