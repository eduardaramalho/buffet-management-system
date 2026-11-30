import pino from "pino";
import { env } from "./env.js";

const isDevelopment = env.nodeEnv === "development";

export const logger = pino({
  level: env.logLevel,
  // pino-pretty é só de desenvolvimento, para logs locais legíveis; a produção mantém JSON pelo menor custo e pela compatibilidade com a ingestão de logs.
  transport: isDevelopment
    ? {
        target: "pino-pretty",
        options: { colorize: true }
      }
    : undefined
});