import { Router } from "express";
import { authenticate } from "../../../auth/presentation/middlewares/authenticate.js";
import { authorize } from "../../../auth/presentation/middlewares/authorize.js";
import { ruleEvaluationController } from "../../infrastructure/factories/rule.factory.js";

// Montado em /api/v1/events junto com (e não no lugar de) o router do próprio módulo de eventos: o
// formato do caminho (/:eventId/rule-matches) nunca colide com as rotas de um segmento do módulo de eventos.
export const ruleEvaluationRoutes = Router();
ruleEvaluationRoutes.use(authenticate);
ruleEvaluationRoutes.get("/:eventId/rule-matches", authorize("rules:evaluate"), ruleEvaluationController.getMatches);
