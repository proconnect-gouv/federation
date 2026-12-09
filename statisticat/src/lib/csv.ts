/** Python's csv.QUOTE_MINIMAL with the default dialect. */
function quoteMinimal(field: string): string {
  return /[",\r\n]/.test(field) ? `"${field.replaceAll('"', '""')}"` : field;
}

/** One CSV row, written the way Python's `csv.writer` does (CRLF endings). */
export function toCsvLine(cells: readonly string[]): string {
  return `${cells.map(quoteMinimal).join(",")}\r\n`;
}
