import { NotFoundError } from "../../../shared/errors/NotFoundError.js";
import { ClientConflictError, ClientManagementError } from "../domain/client.errors.js";
import { isValidDocument, normalizeDocument } from "../domain/document.js";
import type {
  ClientAuditService,
  ClientListFilter,
  ClientRecord,
  ClientRepository,
  ClientType,
  CreateClientInput,
  UpdateClientInput,
} from "../domain/client.types.js";

const ENTITY = "Client";

const optionalText = (value: string | null | undefined) => value?.trim() || null;
const optionalEmail = (value: string | null | undefined) => optionalText(value)?.toLowerCase() ?? null;

export class ClientService {
  constructor(
    private readonly clients: ClientRepository,
    private readonly audit: ClientAuditService,
  ) {}

  list(filter: ClientListFilter = {}) {
    return this.clients.list(filter);
  }

  async get(id: string) {
    const client = await this.clients.findById(id);
    if (!client) throw new NotFoundError("Cliente não encontrado");
    return client;
  }

  async create(input: CreateClientInput, actorId: string) {
    const document = this.prepareDocument(input.type, input.document);
    if (document) await this.assertDocumentAvailable(document);

    const client = await this.clients.create({
      type: input.type,
      name: this.requireName(input.name),
      document,
      email: optionalEmail(input.email),
      phone: optionalText(input.phone),
      notes: optionalText(input.notes),
    });
    // A auditoria grava só identificadores não sensíveis (minimização de dados da LGPD): nada de documento, e-mail ou telefone.
    await this.audit.record({
      userId: actorId,
      action: "CLIENT_CREATED",
      entity: ENTITY,
      entityId: client.id,
      changes: { name: client.name, type: client.type },
    });
    return client;
  }

  async update(id: string, input: UpdateClientInput, actorId: string) {
    const current = await this.get(id);
    const data: UpdateClientInput = {};

    if (input.type !== undefined) data.type = input.type;
    if (input.name !== undefined) data.name = this.requireName(input.name);
    // Trocar o tipo exige revalidar o documento gravado (um CPF não é um CNPJ válido e vice-versa).
    if (input.document !== undefined || input.type !== undefined) {
      const document = this.prepareDocument(data.type ?? current.type, input.document !== undefined ? input.document : current.document);
      if (document && document !== current.document) await this.assertDocumentAvailable(document);
      // Os documentos gravados já estão normalizados, então trocar só o tipo nunca altera o documento.
      if (input.document !== undefined) data.document = document;
    }
    if (input.email !== undefined) data.email = optionalEmail(input.email);
    if (input.phone !== undefined) data.phone = optionalText(input.phone);
    if (input.notes !== undefined) data.notes = optionalText(input.notes);

    const client = await this.clients.update(id, data);
    await this.audit.record({
      userId: actorId,
      action: "CLIENT_UPDATED",
      entity: ENTITY,
      entityId: id,
      changes: { name: client.name, fields: Object.keys(data) },
    });
    return client;
  }

  async remove(id: string, actorId: string): Promise<ClientRecord> {
    const client = await this.get(id);
    const openEvents = await this.clients.countOpenEvents(id);
    if (openEvents > 0) {
      const label = openEvents === 1 ? "1 evento" : `${openEvents} eventos`;
      throw new ClientConflictError(`O cliente possui ${label} em aberto e não pode ser excluído`);
    }

    // O soft delete mantém o vínculo com os eventos encerrados (histórico); os dados pessoais são mantidos (ver ADR 0005).
    const deleted = await this.clients.softDelete(id);
    await this.audit.record({
      userId: actorId,
      action: "CLIENT_DELETED",
      entity: ENTITY,
      entityId: id,
      changes: { name: client.name },
    });
    return deleted;
  }

  private requireName(value: string) {
    const name = value.trim();
    if (!name) throw new ClientManagementError("O nome do cliente é obrigatório");
    return name;
  }

  private prepareDocument(type: ClientType, value: string | null | undefined) {
    if (!value?.trim()) return null;
    const document = normalizeDocument(value);
    if (!isValidDocument(type, document)) throw new ClientManagementError(type === "PF" ? "CPF inválido" : "CNPJ inválido");
    return document;
  }

  private async assertDocumentAvailable(document: string) {
    const owner = await this.clients.findByDocument(document);
    if (!owner) return;
    // Reativar um cliente excluído está fora do escopo hoje, então a mensagem explica por que o documento já está em uso.
    throw new ClientConflictError(owner.deletedAt ? "Este documento pertence a um cliente excluído" : "Já existe um cliente com este documento");
  }
}
