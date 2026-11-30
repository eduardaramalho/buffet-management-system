import { Router } from "express";
import { authenticate } from "../../../auth/presentation/middlewares/authenticate.js";
import { authorize } from "../../../auth/presentation/middlewares/authorize.js";
import { ruleApplicationController } from "../../infrastructure/factories/task.factory.js";

// Montado em /api/v1/events junto com (e não no lugar de) o router do próprio módulo de eventos, mesma
// convenção do ruleEvaluation.routes.ts do módulo de regras.
export const ruleApplicationRoutes = Router();
ruleApplicationRoutes.use(authenticate);
ruleApplicationRoutes.get("/:eventId/rule-applications", authorize("rules:read"), ruleApplicationController.list);
ruleApplicationRoutes.post("/:eventId/apply-rules", authorize("rules:apply"), ruleApplicationController.apply);
