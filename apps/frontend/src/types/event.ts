export const EVENT_STATUSES = ['PLANEJAMENTO', 'CONFIRMADO', 'EM_ANDAMENTO', 'CONCLUIDO', 'CANCELADO'] as const
export type EventStatus = typeof EVENT_STATUSES[number]
export const EVENT_TYPES = ['CASAMENTO', 'ANIVERSARIO', 'FORMATURA', 'CORPORATIVO', 'CONFRATERNIZACAO', 'BATIZADO', 'OUTRO'] as const
export type EventType = typeof EVENT_TYPES[number]

export type Service = { id: string; name: string; isCustom: boolean; createdAt: string; deletedAt: string | null }
export type EventService = { serviceId: string; customLabel: string | null; service: Service }
// Só o que as telas de evento mostram do cliente (o documento fica no módulo de clientes).
export type EventClient = { id: string; name: string; email: string | null; phone: string | null; deletedAt: string | null }
export type Event = {
  id: string; name: string; eventDate: string; endDate: string | null; location: string; serviceType: EventType
  guestsCount: number; observations: string | null; status: EventStatus; createdById: string; createdAt: string
  updatedAt: string; deletedAt: string | null; services: EventService[]
  // Obrigatório: todo evento tem cliente (NOT NULL no banco desde a migration de contract do ADR 0005).
  clientId: string; client: EventClient
  // Linhagem do RF25: sourceEvent e replicas só vêm no GET /events/:id.
  sourceEventId?: string | null
  sourceEvent?: { id: string; name: string; eventDate: string; deletedAt: string | null } | null
  replicas?: Array<{ id: string; name: string; eventDate: string; status: EventStatus }>
}
export type CreateEventInput = Omit<Event, 'id' | 'status' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'services' | 'createdById' | 'client' | 'clientId' | 'sourceEventId' | 'sourceEvent' | 'replicas'> & { clientId: string }
export type UpdateEventInput = Partial<Omit<CreateEventInput, 'createdById'>> & { status?: EventStatus; reason?: string }
export type EventFilters = { status?: EventStatus; from?: string; to?: string; search?: string }