import type { TaskStatus } from "./task.types.js";

/**
 * Ciclo de vida da tarefa (ADR 0014). A tarefa precisa ser iniciada antes de ser concluída, pode voltar de
 * "Em andamento" para "Pendente" (iniciada por engano) e pode ser cancelada enquanto estiver aberta.
 * CONCLUIDA e CANCELADA são terminais, seguindo o ciclo de vida do evento (ADR 0001).
 */
export const TASK_STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  PENDENTE: ["EM_ANDAMENTO", "CANCELADA"],
  EM_ANDAMENTO: ["PENDENTE", "CONCLUIDA", "CANCELADA"],
  CONCLUIDA: [],
  CANCELADA: [],
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  PENDENTE: "Pendente",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
};

export const canTransitionTaskStatus = (from: TaskStatus, to: TaskStatus) => TASK_STATUS_TRANSITIONS[from].includes(to);
