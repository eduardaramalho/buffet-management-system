import { Prisma } from "../../../../generated/client.js";
import type { PrismaClient } from "../../../../generated/client.js";
import type { CreateRuleInput, RuleListFilter, RuleRecord, RuleRepository, UpdateRuleInput } from "../../domain/rule.types.js";

const ruleInclude = { resourceRequirements: true, taskTemplates: true } as const;

// As colunas Json do Prisma exigem o sentinela `Prisma.JsonNull` para gravar um null JSON de fato;
// um `null` simples é ambíguo com "não mexer na coluna" em campos Json que aceitam null.
const toJsonInput = (value: string[] | null | undefined) => {
  if (value === undefined) return undefined;
  return value ?? Prisma.JsonNull;
};

export class PrismaRuleRepository implements RuleRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(input: CreateRuleInput, tx?: unknown) {
    const client = (tx as PrismaClient | undefined) ?? this.prisma;
    const { resourceRequirements, taskTemplates, conditionServiceTypeIn, conditionRequiredServiceIds, ...rule } = input;
    return client.rule.create({
      data: {
        ...rule,
        conditionServiceTypeIn: toJsonInput(conditionServiceTypeIn),
        conditionRequiredServiceIds: toJsonInput(conditionRequiredServiceIds),
        resourceRequirements: { create: resourceRequirements },
        taskTemplates: { create: taskTemplates ?? [] },
      },
      include: ruleInclude,
    }) as unknown as Promise<RuleRecord>;
  }

  findById(id: string) {
    return this.prisma.rule.findFirst({ where: { id, deletedAt: null }, include: ruleInclude }) as unknown as Promise<RuleRecord | null>;
  }

  list(filter: RuleListFilter) {
    return this.prisma.rule.findMany({
      where: {
        deletedAt: null,
        ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
        ...(filter.search ? { name: { contains: filter.search } } : {}),
      },
      orderBy: { name: "asc" },
      include: ruleInclude,
    }) as unknown as Promise<RuleRecord[]>;
  }

  listActive() {
    return this.prisma.rule.findMany({
      where: { deletedAt: null, isActive: true },
      include: ruleInclude,
    }) as unknown as Promise<RuleRecord[]>;
  }

  async update(id: string, input: UpdateRuleInput, tx?: unknown) {
    const client = (tx as PrismaClient | undefined) ?? this.prisma;
    const { resourceRequirements, taskTemplates, conditionServiceTypeIn, conditionRequiredServiceIds, ...rule } = input;
    if (resourceRequirements) {
      // Os requisitos de recurso de uma regra são substituídos por inteiro na atualização: não há histórico a preservar por item.
      await client.ruleResourceRequirement.deleteMany({ where: { ruleId: id } });
    }
    if (taskTemplates !== undefined) {
      await client.ruleTaskTemplate.deleteMany({ where: { ruleId: id } });
    }

    return client.rule.update({
      where: { id },
      data: {
        ...rule,
        conditionServiceTypeIn: toJsonInput(conditionServiceTypeIn),
        conditionRequiredServiceIds: toJsonInput(conditionRequiredServiceIds),
        ...(resourceRequirements ? { resourceRequirements: { create: resourceRequirements } } : {}),
        ...(taskTemplates !== undefined ? { taskTemplates: { create: taskTemplates } } : {}),
      },
      include: ruleInclude,
    }) as unknown as Promise<RuleRecord>;
  }

  softDelete(id: string) {
    return this.prisma.rule.update({
      where: { id },
      data: { deletedAt: new Date() },
      include: ruleInclude,
    }) as unknown as Promise<RuleRecord>;
  }
}
