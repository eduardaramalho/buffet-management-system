import type { EventRepository } from "../../events/domain/event.types.js";
import { formatAuditActivityMessage } from "../../../shared/auditActivity.js";
import { NotFoundError } from "../../../shared/errors/NotFoundError.js";
import type { AuditRepository } from "../domain/user-management.types.js";

const EVENT_HISTORY_LIMIT = 20;

export class AuditHistoryService {
  constructor(
    private readonly events: Pick<EventRepository, "findById">,
    private readonly audits: Pick<AuditRepository, "listByEntity">,
  ) {}

  async listEventHistory(eventId: string) {
    const event = await this.events.findById(eventId);
    if (!event) throw new NotFoundError("Evento não encontrado");

    const logs = await this.audits.listByEntity("Event", eventId, EVENT_HISTORY_LIMIT);
    // O DTO mantém só os dados de negócio (o quê, quem, quando): os códigos de ação/entidade e o JSON de
    // mudanças são detalhes técnicos que não podem chegar ao frontend (KAN-78).
    return logs.slice(0, EVENT_HISTORY_LIMIT).map(({ id, action, entity, changes, actorName, createdAt }) => ({
      id,
      message: formatAuditActivityMessage({ action, entity, changes: changes as never, subject: event.name }),
      actorName,
      createdAt,
    }));
  }
}