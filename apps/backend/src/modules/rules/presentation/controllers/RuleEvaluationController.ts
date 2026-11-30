import type { Request, Response } from "express";
import { RuleManagementError } from "../../application/RuleEngineService.js";
import type { RuleEngineService } from "../../application/RuleEngineService.js";
import type { EventRepository } from "../../../events/domain/event.types.js";

// Endpoint só de prévia: resolve um Event (somente leitura) e delega para a consulta pura evaluate();
// nenhuma tarefa é criada e nenhuma equipe é atribuída aqui, isso é papel da Parte 2.
export class RuleEvaluationController {
  constructor(
    private readonly ruleEngine: RuleEngineService,
    private readonly events: EventRepository,
  ) {}

  getMatches = async (request: Request, response: Response) => {
    const event = await this.events.findById(String(request.params.eventId));
    if (!event) throw new RuleManagementError("Evento não encontrado");

    const contractedServiceIds = event.services.map((service) => service.serviceId);
    const matches = await this.ruleEngine.evaluate(
      { serviceType: event.serviceType, guestsCount: event.guestsCount },
      contractedServiceIds,
    );
    response.json(matches);
  };
}
