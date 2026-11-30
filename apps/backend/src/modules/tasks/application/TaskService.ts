import type {
  AuditService,
  CreateManualTaskInput,
  TaskListFilter,
  TaskReferenceReaders,
  TaskRepository,
  TaskStatus,
  UpdateTaskDetailsInput,
  UpdateTaskInput,
} from "../domain/task.types.js";
import { canTransitionTaskStatus, TASK_STATUS_LABELS } from "../domain/task.statusTransitions.js";

export class TaskManagementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskManagementError";
  }
}

// Mirrors EventStatus's terminal-state convention: a CONCLUIDA/CANCELADA task never changes again.
const TERMINAL_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set<TaskStatus>(["CONCLUIDA", "CANCELADA"]);
const TERMINAL_EVENT_STATUSES: ReadonlySet<string> = new Set(["CONCLUIDO", "CANCELADO"]);
const ACTIVE_TEAM_STATUS = "ATIVA";
const TEAM_NOT_ALLOCATED_MESSAGE = "Aloque a equipe ao evento antes de atribuí-la à tarefa";

export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly audit: AuditService,
    private readonly readers: TaskReferenceReaders,
  ) {}

  list(filter: TaskListFilter = {}) {
    return this.tasks.list(filter);
  }

  async get(id: string) {
    const task = await this.tasks.findById(id);
    if (!task) throw new TaskManagementError("Tarefa não encontrada");
    return task;
  }

  async create(input: CreateManualTaskInput, actorId: string) {
    const event = await this.readers.events.findById(input.eventId);
    if (!event || event.deletedAt) throw new TaskManagementError("Evento não encontrado");
    if (TERMINAL_EVENT_STATUSES.has(event.status)) {
      throw new TaskManagementError("Não é possível criar tarefas em eventos concluídos ou cancelados");
    }

    const assignedTeamId = input.assignedTeamId ?? null;
    if (assignedTeamId) await this.assertTeamAssignable(input.eventId, assignedTeamId);

    const task = await this.tasks.create({
      eventId: input.eventId,
      title: input.title,
      description: input.description ?? null,
      dueDate: input.dueDate ?? null,
      assignedTeamId,
      assignedAt: assignedTeamId ? new Date() : null,
      sourceRuleId: null,
    });
    await this.audit.record({
      userId: actorId,
      action: "TASK_CREATED",
      entity: "Task",
      entityId: task.id,
      changes: { eventId: input.eventId, title: input.title },
    });
    if (assignedTeamId) await this.recordTeamAssignment(task.id, actorId, null, assignedTeamId);
    return task;
  }

  async update(id: string, input: UpdateTaskDetailsInput, actorId: string) {
    const task = await this.get(id);
    assertTaskEditable(task, input);

    const teamChanged = input.assignedTeamId !== undefined && input.assignedTeamId !== task.assignedTeamId;
    if (teamChanged && input.assignedTeamId) await this.assertTeamAssignable(task.eventId, input.assignedTeamId);

    const { data, before, after } = collectTaskChanges(task, input, teamChanged);
    if (Object.keys(data).length === 0) return task;

    const updated = await this.tasks.update(id, data);
    await this.audit.record({ userId: actorId, action: "TASK_UPDATED", entity: "Task", entityId: id, changes: { before, after } });
    if (teamChanged) await this.recordTeamAssignment(id, actorId, task.assignedTeamId, input.assignedTeamId ?? null);
    return updated;
  }

  async remove(id: string, actorId: string) {
    const task = await this.get(id);
    if (TERMINAL_TASK_STATUSES.has(task.status)) {
      throw new TaskManagementError("Tarefas concluídas ou canceladas não podem ser excluídas");
    }
    await this.tasks.softDelete(id);
    await this.audit.record({
      userId: actorId,
      action: "TASK_DELETED",
      entity: "Task",
      entityId: id,
      changes: { eventId: task.eventId, title: task.title, sourceRuleId: task.sourceRuleId },
    });
  }

  private async assertTeamAssignable(eventId: string, teamId: string) {
    const team = await this.readers.teams.findById(teamId);
    if (team?.status !== ACTIVE_TEAM_STATUS) throw new TaskManagementError(TEAM_NOT_ALLOCATED_MESSAGE);
    const allocations = await this.readers.eventTeams.listTeamsByEvent(eventId);
    if (!allocations.some((allocation) => allocation.teamId === teamId)) throw new TaskManagementError(TEAM_NOT_ALLOCATED_MESSAGE);
  }

  private recordTeamAssignment(taskId: string, actorId: string, before: string | null, after: string | null) {
    return this.audit.record({
      userId: actorId,
      action: "TASK_TEAM_ASSIGNED",
      entity: "Task",
      entityId: taskId,
      changes: { before, after },
    });
  }

  async updateStatus(id: string, status: TaskStatus, actorId: string) {
    const task = await this.get(id);
    // ADR 0014: o backend é dono do ciclo de vida; o quadro só oferece os próximos status válidos.
    if (TERMINAL_TASK_STATUSES.has(task.status)) {
      throw new TaskManagementError("Tarefas concluídas ou canceladas não podem mudar de status");
    }
    if (task.status === status) throw new TaskManagementError(`A tarefa já está em ${TASK_STATUS_LABELS[status]}`);
    if (!canTransitionTaskStatus(task.status, status)) {
      throw new TaskManagementError(`Transição de status inválida: de ${TASK_STATUS_LABELS[task.status]} para ${TASK_STATUS_LABELS[status]}`);
    }
    // Um evento encerrado só permite cancelar as tarefas que ficaram abertas, para elas deixarem de contar como abertas.
    const event = await this.readers.events.findById(task.eventId);
    if (event && TERMINAL_EVENT_STATUSES.has(event.status) && status !== "CANCELADA") {
      throw new TaskManagementError("Em eventos concluídos ou cancelados, as tarefas em aberto só podem ser canceladas");
    }

    const updated = await this.tasks.update(id, { status, completedAt: status === "CONCLUIDA" ? new Date() : null });
    await this.audit.record({
      userId: actorId,
      action: "TASK_STATUS_CHANGED",
      entity: "Task",
      entityId: id,
      changes: { before: task.status, after: status },
    });
    return updated;
  }
}

type EditableTask = {
  status: TaskStatus;
  sourceRuleId: string | null;
  title: string;
  description: string | null;
  dueDate: Date | null;
  assignedTeamId: string | null;
};

function assertTaskEditable(task: EditableTask, input: UpdateTaskDetailsInput) {
  if (TERMINAL_TASK_STATUSES.has(task.status)) {
    throw new TaskManagementError("Tarefas concluídas ou canceladas não podem ser editadas");
  }
  if (task.sourceRuleId && input.title !== undefined && input.title !== task.title) {
    // O título é a chave de idempotência do motor de regras: renomear faria o motor gerar a tarefa de novo.
    throw new TaskManagementError("O título de uma tarefa gerada por regra não pode ser alterado");
  }
}

// Só os campos que realmente mudam vão para o repositório e para a trilha de auditoria (antes/depois).
function collectTaskChanges(task: EditableTask, input: UpdateTaskDetailsInput, teamChanged: boolean) {
  const data: UpdateTaskInput = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const track = (field: "title" | "description" | "dueDate" | "assignedTeamId", value: string | Date | null) => {
    Object.assign(data, { [field]: value });
    before[field] = task[field];
    after[field] = value;
  };

  if (input.title !== undefined && input.title !== task.title) track("title", input.title);
  if (input.description !== undefined && input.description !== task.description) track("description", input.description);
  if (input.dueDate !== undefined && input.dueDate?.getTime() !== task.dueDate?.getTime()) track("dueDate", input.dueDate);
  if (teamChanged) {
    track("assignedTeamId", input.assignedTeamId ?? null);
    data.assignedAt = input.assignedTeamId ? new Date() : null;
  }
  return { data, before, after };
}
