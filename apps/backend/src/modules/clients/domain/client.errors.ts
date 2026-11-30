// Os erros ficam no domínio (e não no arquivo do service, como nos módulos mais antigos) porque o repositório
// também lança ClientConflictError quando o índice único do banco barra um documento duplicado.

/** Violação de regra de negócio (mapeada para HTTP 400). */
export class ClientManagementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClientManagementError";
  }
}

/** Conflito com o estado atual: documento duplicado ou cliente com eventos em aberto (mapeado para HTTP 409). */
export class ClientConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClientConflictError";
  }
}
