import type { ReportCell, ReportDocument, ReportExporter } from "../../domain/report.types.js";

const SEPARATOR = ";";
const LINE_BREAK = "\r\n";
const BOM = "﻿";
// Células que começam com estes caracteres são interpretadas como fórmulas pelas planilhas (CSV injection, OWASP).
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[;"\r\n]/;

/**
 * CSV no estilo da RFC 4180 ajustado para o Excel em pt-BR: separador ponto e vírgula (a vírgula é o separador
 * decimal), quebras de linha CRLF e BOM UTF-8 para os acentos abrirem corretamente. Só os dados da tabela são
 * gravados; o período faz parte do nome do arquivo.
 */
export class CsvReportExporter implements ReportExporter {
  readonly contentType = "text/csv; charset=utf-8";
  readonly extension = "csv";

  async render(document: ReportDocument): Promise<Buffer> {
    const lines = [document.columns, ...document.rows].map((row) => row.map(formatCell).join(SEPARATOR));
    return Buffer.from(BOM + lines.join(LINE_BREAK) + LINE_BREAK, "utf8");
  }
}

function formatCell(cell: ReportCell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  const safe = FORMULA_PREFIX.test(cell) ? `'${cell}` : cell;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
