import type { ClientType } from "./client.types.js";

const CPF_PATTERN = /^\d{11}$/;
// Desde julho de 2026 a Receita Federal emite CNPJs alfanuméricos: 12 caracteres [0-9A-Z] + 2 dígitos verificadores numéricos.
// Os CNPJs numéricos continuam válidos e seguem o mesmo algoritmo, então um único validador atende os dois.
const CNPJ_PATTERN = /^[0-9A-Z]{12}\d{2}$/;
const REPEATED_CHAR_PATTERN = /^(.)\1+$/;
const CNPJ_FIRST_WEIGHTS = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_SECOND_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const ASCII_ZERO = 48;

export const normalizeDocument = (value: string) => value.replace(/[.\-/\s]/g, "").toUpperCase();

const mod11Digit = (sum: number) => {
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
};

const cpfDigit = (digits: string, firstWeight: number) =>
  mod11Digit([...digits].reduce((sum, digit, index) => sum + Number(digit) * (firstWeight - index), 0));

export function isValidCpf(value: string): boolean {
  if (!CPF_PATTERN.test(value) || REPEATED_CHAR_PATTERN.test(value)) return false;
  const first = cpfDigit(value.slice(0, 9), 10);
  const second = cpfDigit(value.slice(0, 9) + first, 11);
  return value.endsWith(`${first}${second}`);
}

// Cada caractere vale o seu código ASCII menos 48 (os dígitos mantêm o valor, A = 17 ... Z = 42).
const cnpjDigit = (chars: string, weights: number[]) =>
  mod11Digit([...chars].reduce((sum, char, index) => sum + ((char.codePointAt(0) ?? ASCII_ZERO) - ASCII_ZERO) * weights[index], 0));

export function isValidCnpj(value: string): boolean {
  if (!CNPJ_PATTERN.test(value) || REPEATED_CHAR_PATTERN.test(value)) return false;
  const first = cnpjDigit(value.slice(0, 12), CNPJ_FIRST_WEIGHTS);
  const second = cnpjDigit(value.slice(0, 12) + first, CNPJ_SECOND_WEIGHTS);
  return value.endsWith(`${first}${second}`);
}

export const isValidDocument = (type: ClientType, document: string) => (type === "PF" ? isValidCpf(document) : isValidCnpj(document));
