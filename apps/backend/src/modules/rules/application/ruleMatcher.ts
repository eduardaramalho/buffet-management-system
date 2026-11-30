import type { MatchedRule, RuleEvaluationEventInput, RuleRecord } from "../domain/rule.types.js";

// Núcleo puro de correspondência de regras: a partir das condições gravadas de uma regra e de um snapshot do evento,
// decide se a regra se aplica. Sem efeitos colaterais e sem dependência dos repositórios de Events/Teams: este é o
// "motor de consulta" da Parte 1; disparar ações a partir das correspondências fica inteiramente com a Parte 2.
export const ruleMatchesEvent = (rule: RuleRecord, event: RuleEvaluationEventInput): boolean => {
  const { conditionServiceTypeIn, conditionMinGuests, conditionMaxGuests, conditionRequiredServiceIds } = rule;

  if (conditionServiceTypeIn && conditionServiceTypeIn.length > 0 && !conditionServiceTypeIn.includes(event.serviceType)) {
    return false;
  }
  if (conditionMinGuests != null && event.guestsCount < conditionMinGuests) {
    return false;
  }
  if (conditionMaxGuests != null && event.guestsCount > conditionMaxGuests) {
    return false;
  }
  if (
    conditionRequiredServiceIds &&
    conditionRequiredServiceIds.length > 0 &&
    !conditionRequiredServiceIds.every((serviceId) => event.contractedServiceIds.includes(serviceId))
  ) {
    return false;
  }

  return true;
};

export const toMatchedRule = (rule: RuleRecord): MatchedRule => ({
  rule,
  resourceRequirements: rule.resourceRequirements,
});
