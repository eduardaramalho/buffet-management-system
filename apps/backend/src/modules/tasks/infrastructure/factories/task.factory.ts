import { AuditService } from "../../../auth/application/AuditService.js";
import { PrismaAuditRepository } from "../../../auth/infrastructure/repositories/PrismaAuditRepository.js";
import { prisma } from "../../../../shared/config/database.js";
import { PrismaTransactionRunner } from "../../../../shared/infrastructure/PrismaTransactionRunner.js";
import { PrismaEventRepository } from "../../../events/infrastructure/repositories/PrismaEventRepository.js";
import { PrismaTeamRepository } from "../../../teams/infrastructure/repositories/PrismaTeamRepository.js";
import { PrismaEventTeamRepository } from "../../../teams/infrastructure/repositories/PrismaEventTeamRepository.js";
import { EventTeamService } from "../../../teams/application/EventTeamService.js";
import { ruleEngineService } from "../../../rules/infrastructure/factories/rule.factory.js";
import { RuleEngineExecutionService } from "../../application/RuleEngineExecutionService.js";
import { TaskService } from "../../application/TaskService.js";
import { TaskCommentService } from "../../application/TaskCommentService.js";
import { TaskController } from "../../presentation/controllers/TaskController.js";
import { TaskCommentController } from "../../presentation/controllers/TaskCommentController.js";
import { RuleApplicationController } from "../../presentation/controllers/RuleApplicationController.js";
import { RuleApplicationQueryService } from "../../application/RuleApplicationQueryService.js";
import { PrismaTaskRepository } from "../repositories/PrismaTaskRepository.js";
import { PrismaTaskCommentRepository } from "../repositories/PrismaTaskCommentRepository.js";
import { PrismaRuleApplicationRepository } from "../repositories/PrismaRuleApplicationRepository.js";
import { PrismaRuleTaskTemplateRepository } from "../repositories/PrismaRuleTaskTemplateRepository.js";

const taskRepository = new PrismaTaskRepository(prisma);
const ruleApplicationRepository = new PrismaRuleApplicationRepository(prisma);
const ruleTaskTemplateRepository = new PrismaRuleTaskTemplateRepository(prisma);
const auditService = new AuditService(new PrismaAuditRepository(prisma));
// Reaproveitamento somente leitura dos repositórios de Events/Teams e da instância do RuleEngineService de Rules
// para executar as regras, no mesmo padrão já usado pelo RuleEvaluationController (rule.factory.ts):
// nenhum arquivo desses módulos é alterado, só as classes públicas existentes são instanciadas ou reaproveitadas.
const eventReader = new PrismaEventRepository(prisma);
const teamRepository = new PrismaTeamRepository(prisma);
const eventTeamService = new EventTeamService(new PrismaEventTeamRepository(prisma), auditService);
const transactionRunner = new PrismaTransactionRunner(prisma);

export const taskService = new TaskService(taskRepository, auditService, {
  events: eventReader,
  teams: teamRepository,
  eventTeams: new PrismaEventTeamRepository(prisma),
});
export const ruleEngineExecutionService = new RuleEngineExecutionService(
  ruleEngineService,
  eventReader,
  teamRepository,
  eventTeamService,
  taskRepository,
  ruleApplicationRepository,
  ruleTaskTemplateRepository,
  auditService,
  transactionRunner,
);
export const taskController = new TaskController(taskService);
export const taskCommentController = new TaskCommentController(
  new TaskCommentService(new PrismaTaskCommentRepository(prisma), taskRepository, auditService),
);
export const ruleApplicationQueryService = new RuleApplicationQueryService(eventReader, ruleApplicationRepository);
export const ruleApplicationController = new RuleApplicationController(ruleEngineExecutionService, ruleApplicationQueryService);
