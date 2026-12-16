import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { finished } from "node:stream/promises";
import {
  CSV_HEADER,
  convertLogEntry,
  parseLogLine,
  toAnonymizedCsvLine,
} from "../extract-daily-log/log-to-csv.ts";
import { toCsvLine } from "../lib/csv.ts";
import type { LogcliRunner } from "../lib/logcli.ts";
import { formatStatsCsvFileName } from "../lib/stats-csv-file-name.ts";

const DAY_MS = 86_400_000;
/** Anonymized rows logged to check the CSV format from the job logs. */
const SAMPLE_ROWS = 2;
const LOKI_ADDR = "http://loki-gateway.loki.svc.cluster.local";
const LOG_QUERY =
  '{service_name="core-fca-low"} | json event | __error__="" | event=~"^(SP_REQUESTED_FC_TOKEN|FC_AUTHORIZE_INITIATED)$"';
const COUNT_QUERY =
  'sum(count_over_time({service_name="core-fca-low"}| json event | __error__="" | event=~"^(SP_REQUESTED_FC_TOKEN|FC_AUTHORIZE_INITIATED)$" [24h]))';

export interface ExtractDailyLogConfig {
  /** YYYY-MM-DD, defaults to yesterday (UTC). */
  startDate?: string | undefined;
  /** YYYY-MM-DD, defaults to startDate. */
  endDate?: string | undefined;
  /** Allowed missing logs, in tenths of percent: 1=0.1%, 10=1.0%. */
  countTolerancePermille: number;
  platform: string;
  nuboEnv: string;
  salt: string;
  bucketName: string;
  workDir: string;
}

export interface ExtractDailyLogDeps {
  runLogcli: LogcliRunner;
  s3Client: S3Client;
  now?: () => Date;
}

function parseDay(value: string, name: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${name} must be formatted as YYYY-MM-DD, got "${value}"`);
  }
  const ts = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(ts) || new Date(ts).toISOString().slice(0, 10) !== value) {
    throw new Error(`${name} is not a valid date: "${value}"`);
  }
  return ts;
}

function isoSeconds(ts: number): string {
  return `${new Date(ts).toISOString().slice(0, 19)}Z`;
}

/** Same as `wc -l`: counts newline characters. */
async function countLines(file: string): Promise<number> {
  let count = 0;
  for await (const chunk of createReadStream(file)) {
    for (const byte of chunk as Buffer) if (byte === 0x0a) count++;
  }
  return count;
}

/**
 * Yields the lines of `file`, split on "\n" only, like `wc -l` and jq.
 *
 * `node:readline` is not used on purpose: it also splits on "\r", U+2028 and
 * U+2029, which JSON strings may contain unescaped.
 *
 * This line is read the same way by both:
 *
 *   {"time":1699920000000,"interactionId":"a1b2c3d4","event":"SP_REQUESTED_FC_TOKEN","idpName":"Ministère Fictif","idpSub":"sub-42","spSiret":"12345678900011","idpEmailFqdn":"fictif.gouv.fr","spName":"Démarches Fictives","spRoles":["admin"]}
 *
 * This one, with an invisible U+2028 (shown as ⏎) in `spName`, is cut in two
 * by `node:readline` after `"spName":"Démarches`, and `JSON.parse` then fails
 * with "Unterminated string in JSON":
 *
 *   {"time":1699920000000,"interactionId":"a1b2c3d4","event":"SP_REQUESTED_FC_TOKEN","idpName":"Ministère Fictif","idpSub":"sub-42","spSiret":"12345678900011","idpEmailFqdn":"fictif.gouv.fr","spName":"Démarches⏎Fictives","spRoles":["admin"]}
 */
async function* readLines(file: string): AsyncGenerator<string> {
  let rest = "";
  for await (const chunk of createReadStream(file, { encoding: "utf8" })) {
    const parts = (rest + (chunk as string)).split("\n");
    rest = parts.pop()!;
    yield* parts;
  }
  if (rest !== "") yield rest;
}

interface CsvSummary {
  /** Number of data rows (0 means no CSV must be published). */
  rows: number;
  /** First anonymized data rows, as written in the CSV. */
  samples: string[];
  /** Number of rows per event. */
  events: Map<string, number>;
  /** Time of the first and last extracted logs (UTC). */
  firstTime: string;
  lastTime: string;
}

/** Converts the raw logcli output into the anonymized CSV. */
async function writeCsv(
  logsFile: string,
  csvFile: string,
  config: ExtractDailyLogConfig,
): Promise<CsvSummary> {
  const output = createWriteStream(csvFile);
  const summary: CsvSummary = {
    rows: 0,
    samples: [],
    events: new Map(),
    firstTime: "",
    lastTime: "",
  };
  try {
    for await (const line of readLines(logsFile)) {
      if (line.trim() === "") continue;
      if (summary.rows === 0) output.write(toCsvLine(CSV_HEADER));
      const row = convertLogEntry(parseLogLine(line), config.platform);
      const csvLine = toAnonymizedCsvLine(row, config.salt);
      if (!output.write(csvLine)) {
        await new Promise((resolve) => output.once("drain", resolve));
      }
      summary.rows++;
      if (summary.samples.length < SAMPLE_ROWS) {
        summary.samples.push(csvLine.trimEnd());
      }
      summary.events.set(row.event, (summary.events.get(row.event) ?? 0) + 1);
      if (!summary.firstTime || row.time < summary.firstTime) {
        summary.firstTime = row.time;
      }
      if (row.time > summary.lastTime) summary.lastTime = row.time;
    }
  } finally {
    output.end();
    await finished(output);
  }
  return summary;
}

/** Logs what the CSV looks like, so its format can be checked from the job logs. */
function logCsvSummary(key: string, size: number, summary: CsvSummary): void {
  const events = [...summary.events]
    .map(([event, count]) => `${event || "(empty)"}=${count}`)
    .join(", ");
  console.log(`📄 CSV summary of ${key} (${size} bytes):`);
  console.log(`  Header: ${toCsvLine(CSV_HEADER).trimEnd()}`);
  console.log(`  Data rows: ${summary.rows}`);
  console.log(`  Events: ${events}`);
  console.log(`  Time range: ${summary.firstTime} → ${summary.lastTime}`);
  console.log(`  First ${summary.samples.length} rows (anonymized):`);
  for (const sample of summary.samples) console.log(`    ${sample}`);
}

function checkCount(
  expected: number,
  actual: number,
  tolerancePermille: number,
): void {
  // Tolerance only applies when logs are slightly below the expected count:
  // losing a few logs has a low impact, getting more than expected is a bug.
  let diff = 0;
  let allowed = 0;
  if (expected > actual) {
    diff = expected - actual;
    allowed = Math.floor((expected * tolerancePermille + 999) / 1000);
  } else if (actual > expected) {
    diff = actual - expected;
  }

  if (diff > allowed) {
    throw new Error(
      `Count mismatch! Expected ${expected}, got ${actual} (diff=${diff}, allowed=${allowed}, tolerance=${tolerancePermille}‰)`,
    );
  }
  console.log(
    diff === 0
      ? "✅ Count verification passed (exact match)"
      : `⚠️ Count verification passed with tolerance (diff=${diff}, allowed=${allowed}, tolerance=${tolerancePermille}‰)`,
  );
}

async function readExpectedCount(
  runLogcli: LogcliRunner,
  dayEnd: string,
  outputFile: string,
): Promise<number> {
  await runLogcli(
    [
      "instant-query",
      COUNT_QUERY,
      `--addr=${LOKI_ADDR}`,
      `--now=${dayEnd}`,
      "--output=raw",
    ],
    outputFile,
  );
  const raw = (await readFile(outputFile, "utf8")).trim();
  await rm(outputFile, { force: true });

  // Equivalent of `jq -r '.[0].value[1]'`, null or empty meaning 0.
  const parsed: unknown = raw === "" ? [] : JSON.parse(raw);
  const value = Array.isArray(parsed)
    ? (parsed[0] as { value?: unknown[] } | undefined)?.value?.[1]
    : undefined;
  if (value === undefined || value === null || value === "") return 0;

  const count = Number(value);
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Unexpected count returned by Loki: ${raw}`);
  }
  return count;
}

async function processDay(
  dayStart: number,
  config: ExtractDailyLogConfig,
  deps: ExtractDailyLogDeps,
): Promise<void> {
  const day = new Date(dayStart).toISOString().slice(0, 10);
  const from = isoSeconds(dayStart);
  const to = isoSeconds(dayStart + DAY_MS);
  const nextDay = new Date(dayStart + DAY_MS)
    .toISOString()
    .slice(0, 10)
    .replaceAll("-", "");

  console.log("");
  console.log("=========================================");
  console.log(`📅 Processing day: ${day}`);
  console.log("=========================================");

  const logsFile = join(config.workDir, `loki-daily-logs-${nextDay}.json`);
  const countFile = join(config.workDir, `loki-count-${nextDay}.json`);
  const csvFileName = formatStatsCsvFileName(config.nuboEnv, nextDay);
  const csvFile = join(config.workDir, csvFileName);

  try {
    // Step 1: extract the logs from Loki with logcli
    console.log(`Querying Loki for logs between ${from} and ${to}`);
    await deps.runLogcli(
      [
        "--output=raw",
        `--addr=${LOKI_ADDR}`,
        "query",
        LOG_QUERY,
        "--limit=0",
        "--timezone=UTC",
        `--from=${from}`,
        `--to=${to}`,
        "--forward",
        "--batch=2000",
        "--parallel-duration=1m",
        "--parallel-max-workers=2",
      ],
      logsFile,
    );

    const actual = await countLines(logsFile);
    console.log(`Loki logs count: ${actual}`);

    console.log("Verifying count with Loki instant-query:");
    const expected = await readExpectedCount(deps.runLogcli, to, countFile);
    console.log(`Expected count from Loki: ${expected}`);
    checkCount(expected, actual, config.countTolerancePermille);

    // Step 2: convert the logs into an anonymized CSV
    console.log(`Converting logs to CSV format in the file ${csvFile}`);
    const summary = await writeCsv(logsFile, csvFile, config);
    await rm(logsFile, { force: true });
    if (summary.rows === 0) {
      console.log(`⚠️ WARNING: No log to export for ${day}, skipping`);
      return;
    }
    console.log(`CSV lines count: ${summary.rows + 1}`);
    const size = (await stat(csvFile)).size;
    logCsvSummary(csvFileName, size, summary);

    // Step 3: publish the CSV on the private S3
    console.log(`Sending ${csvFileName} to S3 bucket ${config.bucketName}`);
    await new Upload({
      client: deps.s3Client,
      params: {
        Bucket: config.bucketName,
        Key: csvFileName,
        Body: createReadStream(csvFile),
        ContentType: "text/csv",
        ContentLength: size,
      },
    }).done();
    console.log("✅ SUCCESS: CSV file uploaded to S3 successfully");
  } finally {
    await Promise.all(
      [logsFile, countFile, csvFile].map((f) => rm(f, { force: true })),
    );
  }
}

export default async function extractDailyLog(
  config: ExtractDailyLogConfig,
  deps: ExtractDailyLogDeps,
): Promise<void> {
  console.log("📈 Extracting daily logs...");
  await mkdir(config.workDir, { recursive: true });

  let startTs: number;
  if (config.startDate) {
    startTs = parseDay(config.startDate, "START_DATE");
  } else {
    const now = (deps.now ?? (() => new Date()))();
    startTs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - 1,
    );
    console.log(
      `No start date provided, using yesterday: ${new Date(startTs).toISOString().slice(0, 10)}`,
    );
  }
  const endTs = config.endDate ? parseDay(config.endDate, "END_DATE") : startTs;

  if (endTs < startTs) {
    throw new Error("End date must be >= start date");
  }

  for (let dayTs = startTs; dayTs <= endTs; dayTs += DAY_MS) {
    await processDay(dayTs, config, deps);
  }

  console.log("");
  console.log("=========================================");
  console.log("✅ All days processed successfully");
  console.log("=========================================");
}
