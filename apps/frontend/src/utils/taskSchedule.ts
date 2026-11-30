import type { Task } from '../types/task'

const OPEN_STATUSES: ReadonlySet<string> = new Set(['PENDENTE', 'EM_ANDAMENTO'])

/**
 * Mesma regra dos relatórios e do dashboard do backend (report.metrics.ts): uma tarefa aberta cujo prazo
 * já passou. São as tarefas "esquecidas" que a hipótese da RFC quer reduzir.
 */
export function isTaskOverdue(task: Pick<Task, 'status' | 'dueDate'>, now: Date = new Date()): boolean {
  return OPEN_STATUSES.has(task.status) && task.dueDate !== null && new Date(task.dueDate).getTime() < now.getTime()
}

const dueTime = (task: Pick<Task, 'dueDate'>) => (task.dueDate === null ? Number.POSITIVE_INFINITY : new Date(task.dueDate).getTime())

/**
 * Ordem de execução das tarefas (RFC 3.1.1: "em que sequência devem ser executadas"): o motor de regras define
 * cada prazo a partir de daysBeforeEvent, então o prazo mais próximo vem primeiro. Tarefas sem prazo vão por último;
 * empates mantêm a ordem de criação. Retorna um novo array.
 */
export function sortTasksBySchedule<T extends Pick<Task, 'dueDate' | 'createdAt'>>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => dueTime(a) - dueTime(b) || a.createdAt.localeCompare(b.createdAt))
}
