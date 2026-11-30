import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { pinoHttp } from "pino-http";
import { authRoutes, createAuthRoutes } from "./modules/auth/presentation/routes/auth.routes.js";
import { auditRoutes } from "./modules/auth/presentation/routes/audit.routes.js";
import type { AuthController } from "./modules/auth/presentation/controllers/AuthController.js";
import { userRoutes } from "./modules/auth/presentation/routes/user.routes.js";
import { roleRoutes } from "./modules/auth/presentation/routes/role.routes.js";
import { eventRoutes } from "./modules/events/presentation/routes/event.routes.js";
import { serviceRoutes } from "./modules/events/presentation/routes/service.routes.js";
import { teamRoutes } from "./modules/teams/presentation/routes/team.routes.js";
import { collaboratorRoutes } from "./modules/teams/presentation/routes/collaborator.routes.js";
import { clientRoutes } from "./modules/clients/presentation/routes/client.routes.js";
import { ruleRoutes } from "./modules/rules/presentation/routes/rule.routes.js";
import { ruleEvaluationRoutes } from "./modules/rules/presentation/routes/ruleEvaluation.routes.js";
import { taskRoutes } from "./modules/tasks/presentation/routes/task.routes.js";
import { ruleApplicationRoutes } from "./modules/tasks/presentation/routes/ruleApplication.routes.js";
import { dashboardRoutes } from "./modules/dashboard/presentation/routes/dashboard.routes.js";
import { reportRoutes } from "./modules/reports/presentation/routes/report.routes.js";
import { errorHandler } from "./shared/middlewares/errorHandler.js";
import { env } from "./shared/config/env.js";
import { logger } from "./shared/config/logger.js";
import { httpMetricsMiddleware, metricsRegistry } from "./shared/infrastructure/metrics.js";

const GLOBAL_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const GLOBAL_RATE_LIMIT_MAX_REQUESTS = 600;
const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 5;
const SENSITIVE_AUTH_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const SENSITIVE_AUTH_RATE_LIMIT_MAX_ATTEMPTS = 5;

const allowedOrigins = new Set(
  env.corsOrigin
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

const globalApiLimiter = rateLimit({
  windowMs: GLOBAL_RATE_LIMIT_WINDOW_MS,
  max: GLOBAL_RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Muitas requisições em pouco tempo" }
});

const loginLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  max: LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Muitas tentativas de login. Tente novamente mais tarde." }
});

const sensitiveAuthLimiter = rateLimit({
  windowMs: SENSITIVE_AUTH_RATE_LIMIT_WINDOW_MS,
  max: SENSITIVE_AUTH_RATE_LIMIT_MAX_ATTEMPTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Muitas tentativas. Tente novamente mais tarde." }
});

export const createRateLimitTestApp = (controller: AuthController) => {
  const testApp = express();
  testApp.use(express.json());
  testApp.use(cookieParser());
  testApp.use("/api/v1/auth/login", rateLimit({
    windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
    max: LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Muitas tentativas de login. Tente novamente mais tarde." }
  }));
  testApp.use("/api/v1/auth", createAuthRoutes(controller));
  return testApp;
};

const app = express();

// Precisa ser definido antes dos rate limiters: atrás do Caddy (ADR 0011), todas as requisições teriam o IP do proxy.
app.set("trust proxy", env.trustProxy);

app.use(
  pinoHttp({
    logger,
    genReqId: (_request, response) => {
      const requestId = randomUUID();
      response.setHeader("x-request-id", requestId);
      return requestId;
    },
    customProps: (request, response) => ({
      requestId: request.id,
      method: request.method,
      route: request.originalUrl,
      status: response.statusCode
    })
  })
);

app.use(
  helmet({
    // As respostas da API são só JSON; manter o CSP desligado evita quebrar payloads legítimos e ainda envia os cabeçalhos de segurança básicos.
    contentSecurityPolicy: false
  })
);

app.use(
  cors({
    origin: (requestOrigin, callback) => {
      if (!requestOrigin || allowedOrigins.has(requestOrigin)) {
        return callback(null, true);
      }

      return callback(null, false);
    },
    // O refresh token trafega num cookie httpOnly (ADR 0020). O docker compose local serve o frontend
    // e a API em portas diferentes, então o navegador só envia esse cookie quando credentials é permitido.
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    // Permite ao frontend ler o nome do arquivo das exportações de relatório (CSV/PDF) em deploys com origens diferentes.
    exposedHeaders: ["Content-Disposition"]
  })
);

app.use((request: Request, response: Response, next: NextFunction) => {
  const requestOrigin = request.headers.origin;

  if (requestOrigin && !allowedOrigins.has(requestOrigin)) {
    return response.status(403).json({ message: "Origin não permitida" });
  }

  return next();
});

app.use(httpMetricsMiddleware);

app.get("/api/v1/metrics", async (_request, response, next) => {
  try {
    response.setHeader("Content-Type", metricsRegistry.contentType);
    response.send(await metricsRegistry.metrics());
  } catch (error) {
    next(error);
  }
});

app.use(globalApiLimiter);
app.use("/api/v1/auth/login", loginLimiter);
// A troca de senha confere a senha atual: limitar evita força bruta com um access token roubado.
app.use("/api/v1/auth/change-password", sensitiveAuthLimiter);
app.use(express.json());
// Lê o cookie httpOnly do refresh token nas rotas de autenticação (ADR 0020).
app.use(cookieParser());
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/roles", roleRoutes);
app.use("/api/v1/events", eventRoutes);
app.use("/api/v1/services", serviceRoutes);
app.use("/api/v1/teams", teamRoutes);
app.use("/api/v1/collaborators", collaboratorRoutes);
app.use("/api/v1/clients", clientRoutes);
app.use("/api/v1/rules", ruleRoutes);
app.use("/api/v1/events", ruleEvaluationRoutes);
app.use("/api/v1/tasks", taskRoutes);
app.use("/api/v1/events", ruleApplicationRoutes);
app.use("/api/v1/events", auditRoutes);
app.use("/api/v1/dashboard", dashboardRoutes);
app.use("/api/v1/reports", reportRoutes);

app.get("/api/v1/health", (_req, res) => {
  res.json({
    status: "ok"
  });
});

app.use(errorHandler);

export default app;