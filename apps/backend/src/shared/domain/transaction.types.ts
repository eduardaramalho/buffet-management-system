// Executa uma unidade de trabalho de forma atômica (ex.: uma aplicação de regra: as gravações de Task, RuleApplication
// e EventTeam são confirmadas ou desfeitas juntas). O `tx` entregue a `work` é tipado como `unknown` de propósito,
// em vez do TransactionClient do Prisma, para o código de domínio e de aplicação de todos os módulos continuar
// independente de framework: ele só repassa o handle até as gravações do repositório, e só as implementações
// Prisma dos repositórios sabem convertê-lo de volta num client Prisma de verdade.
export interface TransactionRunner {
  run<T>(work: (tx: unknown) => Promise<T>): Promise<T>;
}
