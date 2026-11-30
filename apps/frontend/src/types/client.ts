export const CLIENT_TYPES = ['PF', 'PJ'] as const
export type ClientType = typeof CLIENT_TYPES[number]
export const CLIENT_TYPE_LABELS: Record<ClientType, string> = { PF: 'Pessoa física', PJ: 'Pessoa jurídica' }

export type Client = {
  id: string
  type: ClientType
  name: string
  // Gravado sem pontuação pela API (CPF: 11 dígitos, CNPJ: 14 caracteres, alfanumérico desde 07/2026).
  document: string | null
  email: string | null
  phone: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export type ClientInput = Pick<Client, 'type' | 'name' | 'document' | 'email' | 'phone' | 'notes'>
export type ClientFilters = { search?: string }
