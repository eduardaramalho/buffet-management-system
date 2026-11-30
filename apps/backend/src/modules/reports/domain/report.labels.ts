import type { EventStatus, EventType } from "../../events/domain/event.types.js";
import type { TaskStatus } from "../../tasks/domain/task.types.js";
import type { TeamSpecialty } from "../../teams/domain/team.types.js";
import type { TaskOrigin } from "./report.types.js";

// Rótulos pt-BR usados só nos arquivos exportados (CSV/PDF). A API JSON mantém os valores do enum; o frontend
// é dono dos rótulos que mostra na tela.
export const eventStatusLabels: Record<EventStatus, string> = {
  PLANEJAMENTO: "Planejamento",
  CONFIRMADO: "Confirmado",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
};

export const eventTypeLabels: Record<EventType, string> = {
  CASAMENTO: "Casamento",
  ANIVERSARIO: "Aniversário",
  FORMATURA: "Formatura",
  CORPORATIVO: "Corporativo",
  CONFRATERNIZACAO: "Confraternização",
  BATIZADO: "Batizado",
  OUTRO: "Outro",
};

export const taskStatusLabels: Record<TaskStatus, string> = {
  PENDENTE: "Pendente",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
};

export const teamSpecialtyLabels: Record<TeamSpecialty, string> = {
  COZINHA: "Cozinha",
  SALAO: "Salão",
  BAR: "Bar",
  DECORACAO: "Decoração",
  LIMPEZA: "Limpeza",
  CERIMONIAL: "Cerimonial",
  OUTRO: "Outro",
};

export const taskOriginLabels: Record<TaskOrigin, string> = { REGRA: "Regra", MANUAL: "Manual" };
