export interface NewSeedUser {
  name: string;
  email: string;
  passwordHash: string;
}

/** Porta de persistência usada pelo seed. Toda gravação é idempotente, para o seed poder rodar a cada deploy (ADR 0011). */
export interface SeedRepository {
  upsertRole(name: string, isProtected: boolean): Promise<string>;
  upsertPermission(key: string): Promise<string>;
  linkRolePermission(roleId: string, permissionId: string): Promise<void>;
  /** Remove os vínculos do papel com qualquer permissão fora da lista (a matriz é a fonte da verdade). */
  revokeRolePermissionsExcept(roleId: string, permissionIds: string[]): Promise<void>;
  hasActiveGenericService(): Promise<boolean>;
  createGenericService(name: string): Promise<void>;
  findUserIdByEmail(email: string): Promise<string | null>;
  createUser(user: NewSeedUser): Promise<string>;
  linkUserRole(userId: string, roleId: string): Promise<void>;
}

export interface SeedOptions {
  /** Usado só quando o admin ainda não existe; um admin existente mantém a senha atual. */
  adminInitialPassword: string | undefined;
}

export interface SeedResult {
  adminCreated: boolean;
}
