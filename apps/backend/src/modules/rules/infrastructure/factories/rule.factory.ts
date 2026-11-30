import { AuditService } from "../../../auth/application/AuditService.js";
import { PrismaAuditRepository } from "../../../auth/infrastructure/repositories/PrismaAuditRepository.js";
import { PrismaEventRepository } from "../../../events/infrastructure/repositories/PrismaEventRepository.js";
import { prisma } from "../../../../shared/config/database.js";
import { RuleEngineService } from "../../application/RuleEngineService.js";
import { RuleController } from "../../presentation/controllers/RuleController.js";
import { RuleEvaluationController } from "../../presentation/controllers/RuleEvaluationController.js";
import { PrismaRuleRepository } from "../repositories/PrismaRuleRepository.js";
import { PrismaTransactionRunner } from "../../../../shared/infrastructure/PrismaTransactionRunner.js";

const ruleRepository = new PrismaRuleRepository(prisma);
const auditService = new AuditService(new PrismaAuditRepository(prisma));
// Reaproveitamento somente leitura do repositório de Events para resolver o snapshot do evento na avaliação de regras;
// nenhum arquivo do módulo de eventos é alterado, só o repositório existente é instanciado aqui.
const eventReader = new PrismaEventRepository(prisma);
const transactionRunner = new PrismaTransactionRunner(prisma);

export const ruleEngineService = new RuleEngineService(ruleRepository, auditService, transactionRunner);
export const ruleController = new RuleController(ruleEngineService);
export const ruleEvaluationController = new RuleEvaluationController(ruleEngineService, eventReader);
