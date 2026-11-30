const TRUST_PROXY_PATTERN = /^\d+$/;
const PROXY_TRUST_DISABLED = 0;

/**
 * Número de proxies reversos na frente da API (ADR 0011). O Express usa esse valor para ler o IP real do cliente
 * no X-Forwarded-For, do qual os rate limiters dependem. Usa-se a contagem de saltos em vez de `true`
 * porque `true` confiaria em qualquer X-Forwarded-For enviado pelo cliente e permitiria burlar os limites.
 */
export const parseTrustProxy = (value: string | undefined): number => {
  const normalized = value?.trim() ?? "";
  if (normalized === "") return PROXY_TRUST_DISABLED;
  if (!TRUST_PROXY_PATTERN.test(normalized)) {
    throw new Error("TRUST_PROXY deve ser um inteiro maior ou igual a 0");
  }
  return Number(normalized);
};
