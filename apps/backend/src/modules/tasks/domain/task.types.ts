
export const taskStatuses = ["PENDENTE", "EM_ANDAMENTO", "CONCLUIDA", "CANCELADA"] as const;
export type TaskStatus = (typeof taskStatuses)[number];

export type TaskRecord = {
  id: string;
  eventId: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  completedAt?: Date | null;
  status: TaskStatus;
  assignedTeamId: string | null;
  // Momento em que a equipe atual foi atribuída; null enquanto não há equipe. Alimenta o relatório de tempo médio de atribuição.
  assignedAt?: Date | null;
  sourceRuleId: string | null;
  // RF25: tarefa manual do evento de origem da qual esta tarefa foi copiada (null quando não é cópia).
  sourceTaskId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

export type CreateTaskInput = {
  eventId: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  assignedTeamId: string | null;
  assignedAt?: Date | null;
  sourceRuleId: string | null;
  sourceTaskId?: string | null;
};

// Tarefa manual = sourceRuleId null (sem coluna própria). O título é opcional por omissão, nunca null.
export type CreateManualTaskInput = {
  eventId: string;
  title: string;
  description?: string | null;
  dueDate?: Date | null;
  assignedTeamId?: string | null;
};

// Chaves omitidas significam "não alterar"; null limpa (description, dueDate) ou remove a equipe (assignedTeamId).
export type UpdateTaskDetailsInput = {
  title?: string;
  description?: string | null;
  dueDate?: Date | null;
  assignedTeamId?: string | null;
};

export type TaskListFilter = {
  eventId?: string;
  status?: TaskStatus;
};

export type UpdateTaskInput = UpdateTaskDetailsInput & {
  status?: TaskStatus;
  completedAt?: Date | null;
  assignedAt?: Date | null;
};

// Portas de leitura enxutas, para este módulo não depender dos contratos completos dos repositórios de Events/Teams.
export interface TaskEventReader {
  findById(id: string): Promise<{ id: string; status: string; deletedAt: Date | null } | null>;
}

export interface TaskTeamReader {
  findById(id: string): Promise<{ id: string; status: string } | null>;
}

export interface TaskEventTeamReader {
  listTeamsByEvent(eventId: string): Promise<{ teamId: string }[]>;
}

export type TaskReferenceReaders = {
  events: TaskEventReader;
  teams: TaskTeamReader;
  eventTeams: TaskEventTeamReader;
};

export interface TaskRepository {
  // tx (opcional): quando informado, o insert participa da transação Prisma de quem chamou
  // em vez de ser confirmado sozinho (ver RuleEngineExecutionService.applyRules).
  create(input: CreateTaskInput, tx?: unknown): Promise<TaskRecord>;
  findById(id: string): Promise<TaskRecord | null>;
  list(filter: TaskListFilter): Promise<TaskRecord[]>;
  // Inclui todas as tarefas do evento, inclusive as canceladas, concluídas e excluídas (soft delete).
  listAllByEventId(eventId: string): Promise<TaskRecord[]>;
  update(id: string, input: UpdateTaskInput): Promise<TaskRecord>;
  softDelete(id: string): Promise<void>;
}

export type RuleApplicationRecord = {
  id: string;
  eventId: string;
  ruleId: string;
  appliedAt: Date;
};

export type RuleApplicationView = {
  ruleId: string;
  ruleName: string;
  appliedAt: Date;
};

// Proteção de idempotência: busca, cria e remove por (eventId, ruleId) em vez do próprio id, porque
// quem chama só quer saber "esta regra já foi aplicada a este evento?".
export interface RuleApplicationRepository {
  listByEvent(eventId: string): Promise<RuleApplicationView[]>;
  findByEventAndRule(eventId: string, ruleId: string): Promise<RuleApplicationRecord | null>;
  // tx (opcional): ver TaskRepository.create acima; mantém esta gravação dentro da mesma transação.
  create(eventId: string, ruleId: string, tx?: unknown): Promise<RuleApplicationRecord>;
  remove(eventId: string, ruleId: string): Promise<void>;
}

// Projeção somente leitura de RuleTaskTemplate: o RuleRepository/RuleEngineService da Parte 1 não
// expõe os templates, então este módulo lê a tabela diretamente em vez de mexer no código da Parte 1.
export type RuleTaskTemplateRecord = {
  id: string;
  ruleId: string;
  title: string;
  description: string | null;
  daysBeforeEvent: number | null;
  // Especialidade da equipe que recebe a tarefa gerada (null: sem atribuição automática).
  specialty?: string | null;
};

export interface RuleTaskTemplateRepository {
  listByRuleId(ruleId: string): Promise<RuleTaskTemplateRecord[]>;
}

export type ExecutionResult = {
  tasksCreated: number;
  tasksSkipped: number;
  teamsAutoAssigned: number;
  alertsGenerated: number;
};

export type ApplyRulesOptions = {
  forceRuleId?: string;
};

export interface AuditService {
  record(input: {
    userId?: string;
    action: string;
    entity: string;
    entityId?: string;
    changes?: Record<string, unknown>;
    reason?: string;
  }): Promise<void>;
}
