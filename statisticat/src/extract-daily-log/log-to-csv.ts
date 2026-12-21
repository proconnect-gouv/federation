import { hashWithSalt } from "../lib/hash.ts";

/**
 * Port of the former `convert_logs_to_csv.jq` + `hash_idp_sub.py` pipeline.
 *
 * The output must stay byte-for-byte identical to what those scripts produced
 * (see log-to-csv.test.ts and its fixtures, generated with the former scripts):
 *  - column values follow jq's semantics (`//` fallback, `tostring`, `@csv`);
 *  - the file is written the way Python's `csv.DictWriter` does it
 *    (minimal quoting, CRLF line endings), since it rewrote the jq output.
 */

export const CSV_HEADER = [
  "id",
  "connexion_type",
  "event",
  "idpLabel",
  "idpSub",
  "spSiret",
  "idpEmailFqdn",
  "plateforme",
  "spName",
  "spRoles",
  "time",
] as const;

const HASHED_COLUMNS = new Set<string>(["id", "idpSub"]);

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type LogEntry = { [k: string]: Json };

/** jq's `a // b`: b when a is null, false or missing. */
function alt(value: Json | undefined, fallback: Json): Json {
  return value === undefined || value === null || value === false
    ? fallback
    : value;
}

/** jq's `tostring`. */
function jqToString(value: Json): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** jq's `tonumber`. */
function jqToNumber(value: Json): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (!Number.isNaN(n)) return n;
  }
  throw new Error(`Cannot parse ${JSON.stringify(value)} as a number`);
}

/** jq's `join("|")`. */
function jqJoin(values: Json[], separator: string): string {
  return values
    .map((v) => {
      if (v === null) return "";
      if (typeof v === "object") {
        throw new Error(`Cannot join ${JSON.stringify(v)}`);
      }
      return String(v);
    })
    .join(separator);
}

/** jq's `strftime("%Y-%m-%dT%H:%M:%S%z")` on a UNIX timestamp in seconds. */
function formatUtc(seconds: number): string {
  const iso = new Date(Math.floor(seconds) * 1000).toISOString();
  return `${iso.slice(0, 19)}+0000`;
}

/** Text a value of jq's `@csv` row reads back as, once parsed by Python. */
function csvCellText(value: Json): string {
  if (value === null) return "";
  if (typeof value === "object") {
    throw new Error(`Cannot write ${JSON.stringify(value)} in a CSV cell`);
  }
  return String(value);
}

export function convertLogEntry(
  log: LogEntry,
  platform: string,
): Record<(typeof CSV_HEADER)[number], string> {
  const event = alt(log["event"], "");
  const id = `${jqToString(alt(log["time"], ""))}-${csvCellText(alt(log["interactionId"], ""))}-${csvCellText(event)}`;

  const connexionType =
    event === "SP_REQUESTED_FC_TOKEN"
      ? "Réussie"
      : event === "FC_AUTHORIZE_INITIATED"
        ? "Initiée"
        : "";

  const roles = alt(log["spRoles"], []);
  const spRoles = Array.isArray(roles) ? jqJoin(roles, "|") : jqToString(roles);

  return {
    id,
    connexion_type: connexionType,
    event: csvCellText(event),
    idpLabel: csvCellText(alt(log["idpName"], "")),
    idpSub: csvCellText(alt(log["idpSub"], "")),
    spSiret: csvCellText(alt(log["spSiret"], "")),
    idpEmailFqdn: csvCellText(alt(log["idpEmailFqdn"], "")),
    plateforme: platform,
    spName: csvCellText(alt(log["spName"], "")),
    spRoles,
    time: formatUtc(jqToNumber(alt(log["time"], 0)) / 1000),
  };
}

/** Python's csv.QUOTE_MINIMAL with the default dialect. */
function quoteMinimal(field: string): string {
  return /[",\r\n]/.test(field) ? `"${field.replaceAll('"', '""')}"` : field;
}

export function toCsvLine(cells: readonly string[]): string {
  return `${cells.map(quoteMinimal).join(",")}\r\n`;
}

export function toAnonymizedCsvLine(
  row: Record<(typeof CSV_HEADER)[number], string>,
  salt: string,
): string {
  return toCsvLine(
    CSV_HEADER.map((column) =>
      HASHED_COLUMNS.has(column) && row[column]
        ? hashWithSalt(row[column], salt)
        : row[column],
    ),
  );
}

export function parseLogLine(line: string): LogEntry {
  const parsed: unknown = JSON.parse(line);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Log line is not a JSON object: ${line.slice(0, 200)}`);
  }
  return parsed as LogEntry;
}
