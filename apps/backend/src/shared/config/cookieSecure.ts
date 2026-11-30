/**
 * Atributo Secure do cookie do refresh token (ADR 0020). A produção roda atrás do Caddy com HTTPS, então
 * lá o padrão é Secure. Execuções locais em HTTP (docker compose, E2E) precisam dele desligado: navegadores além do
 * Chromium descartam cookies Secure em http://localhost. Um valor explícito evita adivinhar pela URL.
 */
export const parseCookieSecure = (value: string | undefined, nodeEnv: string): boolean => {
  const normalized = value?.trim().toLowerCase() ?? "";
  if (normalized === "") return nodeEnv === "production";
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  throw new Error("COOKIE_SECURE deve ser true ou false");
};
