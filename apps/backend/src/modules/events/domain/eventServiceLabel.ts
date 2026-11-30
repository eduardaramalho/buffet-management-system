import type { ServiceRecord } from "./event.types.js";

export type ServiceLabelResult = { ok: true; customLabel: string | null } | { ok: false; message: string };

// O serviço genérico "Outro" precisa de um rótulo livre; os serviços comuns não podem ter um.
// Retorna um resultado em vez de lançar erro, para cada service de aplicação lançar o seu próprio tipo de erro.
export function normalizeServiceLabel(service: Pick<ServiceRecord, "isCustom">, customLabel: string | null | undefined): ServiceLabelResult {
  const label = customLabel?.trim() || null;
  if (service.isCustom && !label) return { ok: false, message: "customLabel é obrigatório para o serviço Outro" };
  if (!service.isCustom && label) return { ok: false, message: "customLabel só pode ser usado para o serviço Outro" };
  return { ok: true, customLabel: label };
}
