export const TASK_STATUSES = ['PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA', 'CANCELADA'] as const
export type TaskStatus = typeof TASK_STATUSES[number]

// Os estados terminais seguem a convenção do EventStatus: uma tarefa que chegou a CONCLUIDA/CANCELADA
// nunca volta para um status não terminal.
export const TERMINAL_TASK_STATUSES: TaskStatus[] = ['CONCLUIDA', 'CANCELADA']

// ADR 0014: mesma matriz do backend (task.statusTransitions.ts). A tarefa precisa ser iniciada antes de ser concluída.
export const TASK_STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  PENDENTE: ['EM_ANDAMENTO', 'CANCELADA'],
  EM_ANDAMENTO: ['PENDENTE', 'CONCLUIDA', 'CANCELADA'],
  CONCLUIDA: [],
  CANCELADA: [],
}

/** Eventos encerrados: suas tarefas abertas só podem ser canceladas. */
export const CLOSED_EVENT_STATUSES: ReadonlySet<string> = new Set(['CONCLUIDO', 'CANCELADO'])

/** Próximos status oferecidos para uma tarefa. Em evento encerrado, as tarefas abertas só podem ser canceladas. */
export function getTaskDestinations(status: TaskStatus, eventStatus?: string): TaskStatus[] {
  const destinations = TASK_STATUS_TRANSITIONS[status]
  return eventStatus && CLOSED_EVENT_STATUSES.has(eventStatus) ? destinations.filter((next) => next === 'CANCELADA') : destinations
}

export type Task = {
  id: string
  eventId: string
  title: string
  description: string | null
  dueDate: string | null
  completedAt?: string | null
  status: TaskStatus
  assignedTeamId: string | null
  assignedAt?: string | null
  sourceRuleId: string | null
  // RF25: tarefa manual do evento de origem da qual esta foi copiada.
  sourceTaskId?: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export type TaskFilters = { eventId?: string; status?: TaskStatus }

export const TASK_TITLE_MAX_LENGTH = 150

export type CreateTaskInput = {
  eventId: string
  title: string
  description?: string
  dueDate?: string
  assignedTeamId?: string
}

// PUT parcial: chaves omitidas não são alteradas; null limpa o campo.
export type UpdateTaskInput = {
  title?: string
  description?: string | null
  dueDate?: string | null
  assignedTeamId?: string | null
}
