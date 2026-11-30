// Porta mínima de logger estruturado (mesmo formato de chamada do pino: objeto de campos e depois a mensagem), para
// os services de aplicação registrarem logs sem depender do pino diretamente; os testes injetam um stub simples.
export interface Logger {
  error(fields: Record<string, unknown>, message: string): void;
}
