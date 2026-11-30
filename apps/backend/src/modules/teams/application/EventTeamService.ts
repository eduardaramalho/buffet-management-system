import type {
  AuditService,
  EventTeamRepository,
  ScheduleWindow,
  TeamAvailability,
} from "../domain/team.types.js";

const TERMINAL_EVENT_STATUSES = ["CONCLUIDO", "CANCELADO"] as const;

type EventInterval = { start: number; end: number };

export class EventTeamManagementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventTeamManagementError";
  }
}

export class EventTeamService {
  constructor(
    private readonly eventTeams: EventTeamRepository,
    private readonly audit: AuditService,
  ) {}

  async assignTeamToEvent(eventId: string, teamId: string, actorId: string, tx?: unknown) {
    const event = await this.eventTeams.findEventById(eventId);
    if (!event || event.deletedAt) throw new EventTeamManagementError("Evento não encontrado");
    if (TERMINAL_EVENT_STATUSES.includes(event.status as (typeof TERMINAL_EVENT_STATUSES)[number])) {
      throw new EventTeamManagementError("Não é possível atribuir equipe a evento concluído ou cancelado");
    }

    const availability = await this.checkAvailability(teamId, event, eventId);
    if (!availability.available) {
      if (availability.reason === "NOT_FOUND") throw new EventTeamManagementError("Equipe não encontrada");
      if (availability.reason === "INACTIVE") throw new EventTeamManagementError("Equipe inativa não pode ser atribuída");
      throw new EventTeamManagementError(`conflito de agenda: a equipe já está atribuída ao evento ${availability.conflictingEvent?.id}`);
    }

    // Só repassa tx quando informado: mantém a chamada idêntica à de antes para quem chama fora
    // de uma transação (ex.: o EventTeamController), em vez de sempre passar um 4º argumento.
    const assignment = tx
      ? await this.eventTeams.assign(eventId, teamId, actorId, tx)
      : await this.eventTeams.assign(eventId, teamId, actorId);
    await this.audit.record({
      userId: actorId,
      action: "TEAM_ASSIGNED_TO_EVENT",
      entity: "Event",
      entityId: eventId,
      changes: { teamId, assignedAt: assignment.assignedAt },
    });
    return assignment;
  }

  // Fonte única da verdade para RN08 (equipe inativa) e RN09 (sobreposição de agenda). Trabalha com uma janela
  // de horário em vez de um evento gravado, para responder também por um evento que ainda não existe
  // (prévia e validação da replicação do RF25). ignoreEventId ignora o próprio evento que está sendo agendado.
  async checkAvailability(teamId: string, schedule: ScheduleWindow, ignoreEventId?: string): Promise<TeamAvailability> {
    const team = await this.eventTeams.findTeamById(teamId);
    if (!team || team.deletedAt) return { available: false, reason: "NOT_FOUND" };
    if (team.status !== "ATIVA") return { available: false, reason: "INACTIVE" };

    const candidate = toInterval(schedule);
    const conflictingEvent = (await this.eventTeams.listEventsByTeam(teamId))
      .filter((existing) => existing.id !== ignoreEventId && !existing.deletedAt)
      .find((existing) => overlaps(candidate, toInterval(existing)));
    if (conflictingEvent) {
      return { available: false, reason: "SCHEDULE_CONFLICT", conflictingEvent: { id: conflictingEvent.id, name: conflictingEvent.name } };
    }
    return { available: true };
  }

  async unassignTeamFromEvent(eventId: string, teamId: string, actorId: string) {
    await this.eventTeams.unassign(eventId, teamId);
    await this.audit.record({
      userId: actorId,
      action: "TEAM_UNASSIGNED_FROM_EVENT",
      entity: "Event",
      entityId: eventId,
      changes: { teamId },
    });
  }

  listTeamsByEvent(eventId: string) {
    return this.eventTeams.listTeamsByEvent(eventId);
  }

  listEventsByTeam(teamId: string) {
    return this.eventTeams.listAssignmentsByTeam(teamId);
  }
}

function toInterval(event: ScheduleWindow): EventInterval {
  if (event.endDate) {
    return { start: event.eventDate.getTime(), end: event.endDate.getTime() };
  }

  const start = new Date(event.eventDate);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

function overlaps(left: EventInterval, right: EventInterval) {
  return left.start < right.end && right.start < left.end;
}
