import { ruleMatchesEvent, toMatchedRule } from "./ruleMatcher.js";
import type {
  AuditService,
  CreateRuleInput,
  MatchedRule,
  RuleEvaluationEvent,
  RuleListFilter,
  RuleRepository,
  UpdateRuleInput,
} from "../domain/rule.types.js";
import type { TransactionRunner } from "../../../shared/domain/transaction.types.js";

export class RuleManagementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleManagementError";
  }
}

const MIN_QUANTITY_FLOOR = 1;
export const MAX_TASK_TEMPLATES_PER_RULE = 20;

// null/undefined e arrays vazios significam "sem restrição" nas condições baseadas em lista.
const normalizeConditionList = <T>(values: T[] | null | undefined): T[] | null => (values && values.length > 0 ? values : null);

export class RuleEngineService {
  constructor(
    private readonly rules: RuleRepository,
    private readonly audit: AuditService,
    private readonly transactions?: TransactionRunner,
  ) {}

  private assertConsistentCondition(
    minGuests: number | null | undefined,
    maxGuests: number | null | undefined,
    resourceRequirements: CreateRuleInput["resourceRequirements"] | undefined,
  ) {
    if (minGuests != null && maxGuests != null && minGuests > maxGuests) {
      throw new RuleManagementError("O mínimo de convidados não pode ser maior que o máximo");
    }
    for (const requirement of resourceRequirements ?? []) {
      if (requirement.minQuantity < MIN_QUANTITY_FLOOR) {
        throw new RuleManagementError("A quantidade mínima de cada especialidade deve ser ao menos 1");
      }
    }
  }

  private validateTaskTemplates(templates: CreateRuleInput["taskTemplates"] | undefined) {
    if (!templates) return;
    if (templates.length > MAX_TASK_TEMPLATES_PER_RULE) {
      throw new RuleManagementError(`Uma regra pode ter no máximo ${MAX_TASK_TEMPLATES_PER_RULE} tarefas`);
    }
    const titles = new Set<string>();
    for (const template of templates) {
      const title = template.title.trim();
      if (!title) throw new RuleManagementError("O título da tarefa é obrigatório");
      if (titles.has(title.toLocaleLowerCase())) throw new RuleManagementError("Os títulos das tarefas devem ser únicos dentro da regra");
      titles.add(title.toLocaleLowerCase());
      if (template.daysBeforeEvent != null && (!Number.isInteger(template.daysBeforeEvent) || template.daysBeforeEvent < 0 || template.daysBeforeEvent > 365)) {
        throw new RuleManagementError("Os dias antes do evento devem estar entre 0 e 365");
      }
    }
  }

  private normalizeTaskTemplates(templates: CreateRuleInput["taskTemplates"]) {
    return templates?.map((template) => ({ ...template, title: template.title.trim(), description: template.description?.trim() || null, specialty: template.specialty ?? null }));
  }

  // ADR 0010: um template só pode apontar para uma especialidade que a própria regra aloca, assim o motor
  // tem a garantia de procurar essa equipe quando o evento for confirmado.
  private assertTemplateSpecialtiesRequired(
    templates: Array<{ title: string; specialty?: string | null }> | undefined,
    requirements: Array<{ specialty: string }> | undefined,
  ) {
    const required = new Set((requirements ?? []).map((requirement) => requirement.specialty));
    const invalid = (templates ?? []).find((template) => template.specialty && !required.has(template.specialty));
    if (invalid) {
      throw new RuleManagementError(`A especialidade da tarefa '${invalid.title.trim()}' precisa estar entre as equipes exigidas pela regra`);
    }
  }

  async create(input: CreateRuleInput) {
    const name = input.name.trim();
    if (!name) throw new RuleManagementError("O nome da regra é obrigatório");
    this.assertConsistentCondition(input.conditionMinGuests, input.conditionMaxGuests, input.resourceRequirements);
    this.validateTaskTemplates(input.taskTemplates);
    this.assertTemplateSpecialtiesRequired(input.taskTemplates, input.resourceRequirements);

    const normalizedInput = {
      ...input,
      name,
      conditionServiceTypeIn: normalizeConditionList(input.conditionServiceTypeIn),
      conditionRequiredServiceIds: normalizeConditionList(input.conditionRequiredServiceIds),
      ...(input.taskTemplates !== undefined ? { taskTemplates: this.normalizeTaskTemplates(input.taskTemplates) } : {}),
    };
    const create = (tx?: unknown) => tx === undefined ? this.rules.create(normalizedInput) : this.rules.create(normalizedInput, tx);
    const rule = await (this.transactions ? this.transactions.run(create) : create());
    await this.audit.record({
      userId: input.createdById,
      action: "RULE_CREATED",
      entity: "Rule",
      entityId: rule.id,
      changes: { name: rule.name },
    });
    return rule;
  }

  list(filter: RuleListFilter = {}) {
    return this.rules.list(filter);
  }

  async get(id: string) {
    const rule = await this.rules.findById(id);
    if (!rule) throw new RuleManagementError("Regra não encontrada");
    return rule;
  }

  async update(id: string, input: UpdateRuleInput, actorId: string) {
    const current = await this.get(id);
    if (input.name !== undefined && !input.name.trim()) {
      throw new RuleManagementError("O nome da regra é obrigatório");
    }

    const minGuests = input.conditionMinGuests !== undefined ? input.conditionMinGuests : current.conditionMinGuests;
    const maxGuests = input.conditionMaxGuests !== undefined ? input.conditionMaxGuests : current.conditionMaxGuests;
    this.assertConsistentCondition(minGuests, maxGuests, input.resourceRequirements);
    this.validateTaskTemplates(input.taskTemplates);
    if (input.taskTemplates !== undefined || input.resourceRequirements !== undefined) {
      this.assertTemplateSpecialtiesRequired(input.taskTemplates ?? current.taskTemplates, input.resourceRequirements ?? current.resourceRequirements);
    }

    const normalizedInput = {
      ...input,
      name: input.name?.trim(),
      conditionServiceTypeIn:
        input.conditionServiceTypeIn !== undefined ? normalizeConditionList(input.conditionServiceTypeIn) : undefined,
      conditionRequiredServiceIds:
        input.conditionRequiredServiceIds !== undefined ? normalizeConditionList(input.conditionRequiredServiceIds) : undefined,
      ...(input.taskTemplates !== undefined ? { taskTemplates: this.normalizeTaskTemplates(input.taskTemplates) } : {}),
    };
    const update = (tx?: unknown) => tx === undefined ? this.rules.update(id, normalizedInput) : this.rules.update(id, normalizedInput, tx);
    const updated = await (this.transactions ? this.transactions.run(update) : update());
    await this.audit.record({
      userId: actorId,
      action: "RULE_UPDATED",
      entity: "Rule",
      entityId: id,
      changes: { beforeTaskTemplates: current.taskTemplates, afterTaskTemplates: updated.taskTemplates, after: updated },
    });
    return updated;
  }

  async remove(id: string, actorId: string) {
    await this.get(id);
    const deleted = await this.rules.softDelete(id);
    await this.audit.record({
      userId: actorId,
      action: "RULE_DELETED",
      entity: "Rule",
      entityId: id,
    });
    return deleted;
  }

  async setActive(id: string, isActive: boolean, actorId: string) {
    await this.get(id);
    const updated = await this.rules.update(id, { isActive });
    await this.audit.record({
      userId: actorId,
      action: "RULE_UPDATED",
      entity: "Rule",
      entityId: id,
      changes: { isActive },
    });
    return updated;
  }

  // Consulta pura: sem gravações e sem chamadas de auditoria. As regras são filtradas por isActive de novo aqui
  // como rede de segurança, embora o listActive() do repositório já exclua as inativas.
  async evaluate(event: RuleEvaluationEvent, contractedServiceIds: string[]): Promise<MatchedRule[]> {
    const activeRules = await this.rules.listActive();
    return activeRules
      .filter((rule) => rule.isActive)
      .filter((rule) => ruleMatchesEvent(rule, { ...event, contractedServiceIds }))
      .map(toMatchedRule);
  }
}
