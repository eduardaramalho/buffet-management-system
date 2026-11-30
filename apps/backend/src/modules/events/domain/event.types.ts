export const eventStatuses = ["PLANEJAMENTO", "CONFIRMADO", "EM_ANDAMENTO", "CONCLUIDO", "CANCELADO"] as const;
export type EventStatus = (typeof eventStatuses)[number];

export const eventTypes = ["CASAMENTO", "ANIVERSARIO", "FORMATURA", "CORPORATIVO", "CONFRATERNIZACAO", "BATIZADO", "OUTRO"] as const;
export type EventType = (typeof eventTypes)[number];

export type ServiceRecord = {
  id: string;
  name: string;
  isCustom: boolean;
  createdAt: Date;
  deletedAt: Date | null;
};

export type EventServiceRecord = {
  serviceId: string;
  customLabel: string | null;
  service: ServiceRecord;
};

// Modelo de leitura do cliente do evento: só o que as telas de evento mostram (sem documento).
export type EventClientSummary = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  deletedAt: Date | null;
};

export type EventRecord = {
  id: string;
  name: string;
  eventDate: Date;
  endDate: Date | null;
  location: string;
  serviceType: EventType;
  guestsCount: number;
  observations: string | null;
  status: EventStatus;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  services: EventServiceRecord[];
  // Obrigatório desde a migration de contract 20261103210000_require_event_client (ADR 0005).
  clientId: string;
  client: EventClientSummary;
  // Linhagem do RF25. sourceEventId vem em toda leitura; sourceEvent e replicas só na leitura do detalhe
  // (findDetailById), para as listas e os snapshots de auditoria continuarem leves.
  sourceEventId?: string | null;
  sourceEvent?: EventLineageSource | null;
  replicas?: EventReplicaSummary[];
};

export type EventLineageSource = { id: string; name: string; eventDate: Date; deletedAt: Date | null };
export type EventReplicaSummary = { id: string; name: string; eventDate: Date; status: EventStatus };

export type CreateEventInput = {
  name: string;
  eventDate: Date;
  endDate: Date | null;
  location: string;
  serviceType: EventType;
  guestsCount: number;
  observations: string | null;
  createdById: string;
  clientId: string;
};

export type UpdateEventInput = Partial<Omit<CreateEventInput, "createdById">> & {
  status?: EventStatus;
  reason?: string;
};

export type EventListFilter = {
  status?: EventStatus;
  from?: Date;
  to?: Date;
  search?: string;
};

export type AttachServiceInput = {
  eventId: string;
  serviceId: string;
  customLabel?: string | null;
};

export interface EventRepository {
  create(input: CreateEventInput & { status: "PLANEJAMENTO" }): Promise<EventRecord>;
  findById(id: string): Promise<EventRecord | null>;
  // Igual ao findById, mais a linhagem do RF25 (evento de origem e réplicas), para a Central do evento.
  findDetailById(id: string): Promise<EventRecord | null>;
  list(filter: EventListFilter): Promise<EventRecord[]>;
  update(id: string, input: UpdateEventInput): Promise<EventRecord>;
  softDelete(id: string): Promise<EventRecord>;
  // Só eventos excluídos (soft delete): a lista da visão "Excluídos" e a verificação da restauração.
  findDeletedById(id: string): Promise<EventRecord | null>;
  listDeleted(): Promise<EventRecord[]>;
  restore(id: string): Promise<EventRecord>;
  attachService(input: AttachServiceInput): Promise<EventRecord>;
  detachService(eventId: string, serviceId: string): Promise<void>;
}

export interface ServiceRepository {
  findById(id: string): Promise<ServiceRecord | null>;
  // RF06: serviço ativo com este nome (a collation do MySQL já ignora maiúsculas e acentos).
  findActiveByName(name: string, excludeId?: string): Promise<ServiceRecord | null>;
  // RF06 / ADR 0001: a entrada genérica "Outro" é única no catálogo ativo.
  findActiveCustom(): Promise<ServiceRecord | null>;
  list(): Promise<ServiceRecord[]>;
  create(input: { name: string; isCustom: boolean }): Promise<ServiceRecord>;
  update(id: string, input: { name?: string; isCustom?: boolean }): Promise<ServiceRecord>;
  softDelete(id: string): Promise<ServiceRecord>;
}

export interface EventAuditService {
  record(input: {
    userId?: string;
    action: string;
    entity: string;
    entityId?: string;
    changes?: Record<string, unknown>;
    reason?: string;
  }): Promise<void>;
}

// Porta para o módulo de clientes: resolve um cliente ativo (não excluído). Fica aqui para Events não
// importar o módulo de clientes diretamente; a factory injeta o PrismaClientRepository, que tem esse formato.
export interface EventClientReader {
  findById(id: string): Promise<{ id: string } | null>;
}

// Porta para o módulo da Parte 2 do motor de regras (tasks), mantida aqui em vez de importar o service
// concreto, para evitar uma dependência em tempo de execução de Events para o módulo de tarefas.
export interface EventRuleExecutionTrigger {
  applyRules(eventId: string, actorId: string): Promise<unknown>;
}