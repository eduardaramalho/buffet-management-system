// RF25: uma tarefa manual copiada mantém a mesma distância (em milissegundos) do evento que tinha
// no evento de origem, então "7 dias antes às 09:30" continua "7 dias antes às 09:30".
export function shiftDueDate(dueDate: Date | null, sourceEventDate: Date, newEventDate: Date): Date | null {
  if (!dueDate) return null;
  const offsetFromEvent = dueDate.getTime() - sourceEventDate.getTime();
  return new Date(newEventDate.getTime() + offsetFromEvent);
}

export function isBefore(date: Date | null, reference: Date): boolean {
  return date !== null && date.getTime() < reference.getTime();
}
