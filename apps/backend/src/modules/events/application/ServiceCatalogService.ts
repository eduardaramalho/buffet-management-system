import { NotFoundError } from "../../../shared/errors/NotFoundError.js";
import type { EventAuditService, ServiceRecord, ServiceRepository } from "../domain/event.types.js";

/** Violação de regra de negócio no catálogo (HTTP 400). */
export class ServiceCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ServiceCatalogError";
  }
}

/** Conflito com o catálogo atual: nome duplicado ou um segundo serviço genérico (HTTP 409). */
export class ServiceCatalogConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ServiceCatalogConflictError";
  }
}

const NOT_FOUND = "Serviço não encontrado";

/**
 * RF06 (ADR 0009): catálogo de serviços contratáveis.
 * - Os nomes são únicos entre os serviços ativos (maiúsculas e acentos ignorados pela collation do MySQL).
 * - "Outro" (isCustom) é uma entrada única e protegida (ADR 0001): não pode ser removido, e nenhum serviço
 *   muda de tipo, pois isso invalidaria os rótulos personalizados já gravados nos eventos contratados.
 * - A remoção é soft delete: os eventos mantêm o serviço no histórico; novos eventos deixam de oferecê-lo.
 */
export class ServiceCatalogService {
  constructor(
    private readonly services: ServiceRepository,
    private readonly audit: EventAuditService
  ) {}

  list() {
    return this.services.list();
  }

  async get(id: string): Promise<ServiceRecord> {
    const service = await this.services.findById(id);
    if (!service) throw new NotFoundError(NOT_FOUND);
    return service;
  }

  async create(input: { name: string; isCustom: boolean }, actorId: string): Promise<ServiceRecord> {
    const name = this.normalizeName(input.name);
    await this.assertNameAvailable(name);
    if (input.isCustom && (await this.services.findActiveCustom())) {
      throw new ServiceCatalogConflictError("O catálogo já tem o serviço genérico Outro");
    }

    const data = { name, isCustom: input.isCustom };
    const service = await this.services.create(data);
    await this.audit.record({ userId: actorId, action: "SERVICE_CREATED", entity: "Service", entityId: service.id, changes: data });
    return service;
  }

  async update(id: string, input: { name?: string; isCustom?: boolean }, actorId: string): Promise<ServiceRecord> {
    const current = await this.get(id);
    if (input.isCustom !== undefined && input.isCustom !== current.isCustom) {
      throw new ServiceCatalogError("O tipo do serviço não pode ser alterado");
    }

    const data: { name?: string } = {};
    if (input.name !== undefined) {
      data.name = this.normalizeName(input.name);
      await this.assertNameAvailable(data.name, id);
    }

    const updated = await this.services.update(id, data);
    await this.audit.record({
      userId: actorId,
      action: "SERVICE_UPDATED",
      entity: "Service",
      entityId: id,
      changes: { name: updated.name, before: { name: current.name }, after: { name: updated.name } },
    });
    return updated;
  }

  async remove(id: string, actorId: string): Promise<ServiceRecord> {
    const current = await this.get(id);
    if (current.isCustom) throw new ServiceCatalogError("O serviço genérico Outro não pode ser excluído");

    const removed = await this.services.softDelete(id);
    await this.audit.record({ userId: actorId, action: "SERVICE_DELETED", entity: "Service", entityId: id, changes: { name: current.name } });
    return removed;
  }

  private normalizeName(name: string) {
    const trimmed = name.trim();
    if (!trimmed) throw new ServiceCatalogError("Informe o nome do serviço");
    return trimmed;
  }

  private async assertNameAvailable(name: string, excludeId?: string) {
    const sameName = excludeId ? await this.services.findActiveByName(name, excludeId) : await this.services.findActiveByName(name);
    if (sameName) throw new ServiceCatalogConflictError("Já existe um serviço com este nome");
  }
}