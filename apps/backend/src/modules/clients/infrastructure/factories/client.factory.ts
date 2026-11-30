import { AuditService } from "../../../auth/application/AuditService.js";
import { PrismaAuditRepository } from "../../../auth/infrastructure/repositories/PrismaAuditRepository.js";
import { prisma } from "../../../../shared/config/database.js";
import { ClientService } from "../../application/ClientService.js";
import { ClientController } from "../../presentation/controllers/ClientController.js";
import { PrismaClientRepository } from "../repositories/PrismaClientRepository.js";

// Exportado para o módulo de eventos validar o cliente do evento pela porta EventClientReader.
export const clientRepository = new PrismaClientRepository(prisma);
const auditService = new AuditService(new PrismaAuditRepository(prisma));

export const clientService = new ClientService(clientRepository, auditService);
export const clientController = new ClientController(clientService);
