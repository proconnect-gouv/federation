/**
 * Same CSV format as the `statisticat` writer (`statisticat/src/lib/csv.ts`),
 * which `publish-to-grist` reads: Python's csv.QUOTE_MINIMAL, CRLF lines.
 */
function quoteMinimal(field: string): string {
  return /[",\r\n]/.test(field) ? `"${field.replaceAll('"', '""')}"` : field;
}

function toCsvLine(cells: readonly string[]): string {
  return `${cells.map(quoteMinimal).join(",")}\r\n`;
}

/** Header line, then one line per record sorted by `UID`. */
export function toGristCsv<Record extends { UID: string }>(
  columns: readonly (keyof Record & string)[],
  records: Record[],
): string {
  // Sorted to write the same file when nothing changed.
  const sorted = [...records].sort((a, b) => a.UID.localeCompare(b.UID));
  return [
    toCsvLine(columns),
    ...sorted.map((record) =>
      toCsvLine(columns.map((column) => String(record[column]))),
    ),
  ].join("");
}
