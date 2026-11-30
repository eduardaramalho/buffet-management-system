import type { TransactionRunner } from "../../../shared/domain/transaction.types.js";
import type { CreateEventInput, EventAuditService, EventRecord, EventStatus, EventType, ServiceRecord } from "./event.types.js";

// RF25 (ADR 0008): reaproveitar um evento anterior como base de um novo. Só as tarefas manuais e as
// equipes alocadas são copiadas; as tarefas geradas por regra são geradas de novo pelo motor na confirmação.

export type ReplicationSchedule = {
  eventDate: Date;
  endDate: Date | null;
};

export type TeamUnavailableReason = "NOT_FOUND" | "INACTIVE" | "SCHEDULE_CONFLICT";

export type TeamAvailability =
  | { available: true }
  | { available: false; reason: TeamUnavailableReason; conflictingEvent?: { id: string; name: string } };

// ----- Entrada do POST /events/:id/replicate -----

export type ReplicatedServiceInput = {
  serviceId: string;
  customLabel?: string | null;
};

// Chaves omitidas mantêm o valor da origem; dueDate omitido significa "recalcular", null significa "sem prazo".
export type ReplicatedTaskInput = {
  sourceTaskId: string;
  title?: string;
  description?: string | null;
  dueDate?: Date | null;
};

export type ReplicateEventInput = Omit<CreateEventInput, "createdById"> & {
  services: ReplicatedServiceInput[];
  tasks: ReplicatedTaskInput[];
  teamIds: string[];
};

// ----- Saída do GET /events/:id/replication-preview -----

export type ReplicationWarning =
  | { code: "CLIENT_UNAVAILABLE" }
  | { code: "SERVICE_UNAVAILABLE"; serviceId: string; name: string };

export type ReplicationPreviewService = {
  serviceId: string;
  name: string;
  isCustom: boolean;
  customLabel: string | null;
};

export type ReplicationPreviewTask = {
  sourceTaskId: string;
  title: string;
  description: string | null;
  sourceStatus: string;
  originalDueDate: Date | null;
  dueDate: Date | null;
  dueDateInPast: boolean;
  assignedTeamId: string | null;
  selected: boolean;
};

export type ReplicationPreviewTeam = {
  teamId: string;
  name: string;
  specialty: string;
  available: boolean;
  reason: TeamUnavailableReason | null;
  conflictingEvent: { id: string; name: string } | null;
};

export type ReplicationPreview = {
  source: { id: string; name: string; status: EventStatus; eventDate: Date; endDate: Date | null };
  draft: {
    location: string;
    serviceType: EventType;
    guestsCount: number;
    observations: string | null;
    // Null quando o cliente do evento de origem foi excluído (CLIENT_UNAVAILABLE): o usuário escolhe outro.
    clientId: string | null;
    services: ReplicationPreviewService[];
  };
  warnings: ReplicationWarning[];
  tasks: ReplicationPreviewTask[];
  teams: ReplicationPreviewTeam[];
};

export type ReplicationTeamConflict = {
  teamId: string;
  reason: TeamUnavailableReason;
  conflictingEvent: { id: string; name: string } | null;
};

// ----- Portas (implementadas pelos repositórios Prisma e pelo módulo de equipes, ligadas em event.factory) -----

export type CreateReplicaInput = CreateEventInput & {
  sourceEventId: string;
  services: { serviceId: string; customLabel: string | null }[];
};

export interface ReplicationEventStore {
  findById(id: string): Promise<EventRecord | null>;
  createReplica(input: CreateReplicaInput, tx: unknown): Promise<EventRecord>;
}

// Aplica as mesmas validações de uma criação comum (RN03, data futura, cliente ativo).
export interface EventCreationPolicy {
  assertCanCreate(input: CreateEventInput): Promise<void>;
}

export interface ReplicationServiceCatalog {
  findById(id: string): Promise<ServiceRecord | null>;
}

export type ReplicationSourceTask = {
  id: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  status: string;
  assignedTeamId: string | null;
  sourceRuleId: string | null;
};

export type CreateReplicatedTaskInput = {
  eventId: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  assignedTeamId: string | null;
  assignedAt: Date | null;
  sourceRuleId: null;
  sourceTaskId: string;
};

export interface ReplicationTaskStore {
  // Tarefas não excluídas do evento (o repositório já filtra os registros com soft delete).
  listByEvent(eventId: string): Promise<ReplicationSourceTask[]>;
  create(input: CreateReplicatedTaskInput, tx: unknown): Promise<{ id: string }>;
}

export interface ReplicationTeamGateway {
  listTeamsByEvent(eventId: string): Promise<{ teamId: string }[]>;
  findTeam(teamId: string): Promise<{ id: string; name: string; specialty: string } | null>;
  checkAvailability(teamId: string, schedule: ReplicationSchedule): Promise<TeamAvailability>;
  assign(eventId: string, teamId: string, actorId: string, tx: unknown): Promise<unknown>;
}

export type EventReplicationDependencies = {
  events: ReplicationEventStore;
  creationPolicy: EventCreationPolicy;
  catalog: ReplicationServiceCatalog;
  tasks: ReplicationTaskStore;
  teams: ReplicationTeamGateway;
  transactions: TransactionRunner;
  audit: EventAuditService;
  now?: () => Date;
};
