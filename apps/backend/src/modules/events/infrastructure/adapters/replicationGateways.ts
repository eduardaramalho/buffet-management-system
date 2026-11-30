import type { CreateTaskInput, TaskListFilter, TaskRecord } from "../../../tasks/domain/task.types.js";
import type { ScheduleWindow, TeamAvailability } from "../../../teams/domain/team.types.js";
import type { ReplicationTaskStore, ReplicationTeamGateway } from "../../domain/eventReplication.types.js";

// Adaptadores dos módulos de tarefas e equipes para as portas de replicação do RF25. Tipados pelo mínimo
// que cada módulo expõe, para Events depender de contratos, e não dos services de aplicação deles.

type TaskStoreSource = {
  list(filter: TaskListFilter): Promise<TaskRecord[]>;
  create(input: CreateTaskInput, tx?: unknown): Promise<TaskRecord>;
};

export function createReplicationTaskStore(tasks: TaskStoreSource): ReplicationTaskStore {
  return {
    listByEvent: (eventId) => tasks.list({ eventId }),
    create: (input, tx) => tasks.create(input, tx),
  };
}

type TeamGatewaySources = {
  teams: { findById(id: string): Promise<{ id: string; name: string; specialty: string } | null> };
  eventTeams: {
    listTeamsByEvent(eventId: string): Promise<{ teamId: string }[]>;
    checkAvailability(teamId: string, schedule: ScheduleWindow): Promise<TeamAvailability>;
  };
  assignments: { assign(eventId: string, teamId: string, assignedById: string, tx?: unknown): Promise<unknown> };
};

export function createReplicationTeamGateway({ teams, eventTeams, assignments }: TeamGatewaySources): ReplicationTeamGateway {
  return {
    listTeamsByEvent: (eventId) => eventTeams.listTeamsByEvent(eventId),
    findTeam: (teamId) => teams.findById(teamId),
    checkAvailability: (teamId, schedule) => eventTeams.checkAvailability(teamId, schedule),
    // Grava pelo repositório com a transação: EventTeamService.assignTeamToEvent lê o
    // evento fora da transação e não enxergaria a réplica que ainda está sendo criada.
    assign: (eventId, teamId, actorId, tx) => assignments.assign(eventId, teamId, actorId, tx),
  };
}
