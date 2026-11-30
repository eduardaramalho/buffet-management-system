import { CLOSED_EVENT_STATUSES, getTaskDestinations, TERMINAL_TASK_STATUSES, type TaskStatus } from '../types/task'

/** O que o quadro faz quando um card é solto em uma coluna (KAN-77, ADR 0017). */
export type TaskDropDecision = { kind: 'none' } | { kind: 'move' } | { kind: 'confirm' } | { kind: 'reject'; reason: string }

/**
 * Por que um movimento não é permitido, em linguagem do usuário, ou null quando é permitido (ou nem é um movimento).
 * A matriz em si fica em getTaskDestinations (ADR 0014); aqui ela só é explicada.
 */
export function getMoveBlockReason(task: { status: TaskStatus }, target: TaskStatus, eventStatus?: string): string | null {
  if (task.status === target || getTaskDestinations(task.status, eventStatus).includes(target)) return null
  if (TERMINAL_TASK_STATUSES.includes(task.status)) return 'Tarefas concluídas ou canceladas não mudam mais de status.'
  if (eventStatus && CLOSED_EVENT_STATUSES.has(eventStatus)) return 'O evento já foi encerrado: as tarefas abertas só podem ser canceladas.'
  if (task.status === 'PENDENTE' && target === 'CONCLUIDA') return 'Inicie a tarefa antes de concluir: mova primeiro para Em andamento.'
  return 'Movimento não permitido.'
}

/** Cancelar é terminal, por isso pede confirmação; qualquer outro movimento válido acontece na hora. */
export function decideTaskDrop(task: { status: TaskStatus }, target: TaskStatus, eventStatus?: string): TaskDropDecision {
  if (task.status === target) return { kind: 'none' }
  const reason = getMoveBlockReason(task, target, eventStatus)
  if (reason) return { kind: 'reject', reason }
  return target === 'CANCELADA' ? { kind: 'confirm' } : { kind: 'move' }
}
