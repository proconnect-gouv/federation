import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mockClient, type AwsClientStub } from "aws-sdk-client-mock";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterEach,
  beforeEach,
  describe,
  it,
  mock,
  type Mock,
} from "node:test";
import type { LogcliRunner } from "../lib/logcli.ts";
import extractDailyLog, {
  type ExtractDailyLogConfig,
} from "./extract-daily-log-job.ts";

const fixture = (name: string): Promise<string> =>
  readFile(
    new URL(`../extract-daily-log/fixtures/${name}`, import.meta.url),
    "utf8",
  );

/** Fake logcli returning `logs` for `query` and `count` for `instant-query`. */
function fakeLogcli(logs: string, count: number | null) {
  const calls: string[][] = [];
  const runner: LogcliRunner = async (args, outputFile) => {
    calls.push(args);
    await writeFile(
      outputFile,
      args[0] === "instant-query"
        ? count === null
          ? "[]"
          : JSON.stringify([{ metric: {}, value: [0, String(count)] }])
        : logs,
    );
  };
  return { runner, calls };
}

let s3Mock: AwsClientStub<S3Client>;
let workDir: string;
let logMock: Mock<(...args: unknown[]) => void>;

/** Everything the job logged, one entry per console.log call. */
const logged = (): string[] =>
  logMock.mock.calls.map((call) => call.arguments.join(" "));

function config(
  overrides: Partial<ExtractDailyLogConfig> = {},
): ExtractDailyLogConfig {
  return {
    startDate: "2023-11-14",
    countTolerancePermille: 0,
    platform: "Internet",
    nuboEnv: "nubo12",
    salt: "test-salt",
    bucketName: "private-bucket",
    workDir,
    ...overrides,
  };
}

describe("extractDailyLog", () => {
  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), "statisticat-"));
    s3Mock = mockClient(S3Client);
    s3Mock.rejects(new Error("Unexpected S3 command"));
    s3Mock.on(PutObjectCommand).resolves({});
    logMock = mock.method(console, "log", () => {});
  });

  afterEach(async () => {
    s3Mock.restore();
    mock.restoreAll();
    await rm(workDir, { recursive: true, force: true });
  });

  it("uploads the anonymized CSV of the day, named after the next day", async () => {
    const logs = await fixture("logs.ndjson");
    const { runner, calls } = fakeLogcli(logs, 6);

    await extractDailyLog(config(), {
      runLogcli: runner,
      s3Client: new S3Client({ region: "eu-west-1" }),
    });

    assert.equal(calls[0]![0], "instant-query");
    assert.ok(calls[0]!.includes("--now=2023-11-15T00:00:00Z"));
    assert.deepEqual(calls[1], [
      "--output=raw",
      "--addr=http://loki-gateway.loki.svc.cluster.local",
      "query",
      '{service_name="core-fca-low"} | json event | __error__="" | event=~"^(SP_REQUESTED_FC_TOKEN|FC_AUTHORIZE_INITIATED)$"',
      "--limit=0",
      "--timezone=UTC",
      "--from=2023-11-14T00:00:00Z",
      "--to=2023-11-15T00:00:00Z",
      "--forward",
      "--batch=2000",
      "--parallel-duration=1m",
      "--parallel-max-workers=2",
    ]);

    const puts = s3Mock.commandCalls(PutObjectCommand);
    assert.equal(puts.length, 1);
    const input = puts[0]!.args[0].input;
    assert.partialDeepStrictEqual(input, {
      Bucket: "private-bucket",
      Key: "fcastats_k8s-nubo12_20231115.csv",
      ContentType: "text/csv",
    });
    assert.equal(
      Buffer.from(input.Body as Uint8Array).toString(),
      await fixture("expected.csv"),
    );
    assert.deepEqual(await readdir(workDir), [], "temporary files removed");
  });

  it("logs a summary of the CSV to check its format", async () => {
    const { runner } = fakeLogcli(await fixture("logs.ndjson"), 6);

    await extractDailyLog(config(), {
      runLogcli: runner,
      s3Client: new S3Client({ region: "eu-west-1" }),
    });

    const [header, ...rows] = (await fixture("expected.csv")).split("\r\n");
    const size = Buffer.byteLength(await fixture("expected.csv"));
    const logs = logged();
    const start = logs.indexOf(
      `📄 CSV summary of fcastats_k8s-nubo12_20231115.csv (${size} bytes):`,
    );
    assert.notEqual(start, -1, "summary logged");
    assert.deepEqual(logs.slice(start + 1, start + 9), [
      `  Header: ${header}`,
      "  Data rows: 6",
      "  Events: SP_REQUESTED_FC_TOKEN=3, FC_AUTHORIZE_INITIATED=2, OTHER_EVENT=1",
      "  Time range: 1970-01-01T00:00:00+0000 → 2023-11-14T22:13:24+0000",
      "  First 2 rows (anonymized):",
      `    ${rows[0]}`,
      `    ${rows[1]}`,
      `Sending fcastats_k8s-nubo12_20231115.csv to S3 bucket private-bucket`,
    ]);
  });

  it("processes every day of the range", async () => {
    const { runner, calls } = fakeLogcli(await fixture("logs.ndjson"), 6);

    await extractDailyLog(
      config({ startDate: "2023-11-30", endDate: "2023-12-02" }),
      { runLogcli: runner, s3Client: new S3Client({ region: "eu-west-1" }) },
    );

    assert.deepEqual(
      s3Mock.commandCalls(PutObjectCommand).map((c) => c.args[0].input.Key),
      [
        "fcastats_k8s-nubo12_20231201.csv",
        "fcastats_k8s-nubo12_20231202.csv",
        "fcastats_k8s-nubo12_20231203.csv",
      ],
    );
    assert.equal(calls.length, 6);
  });

  it("defaults to yesterday (UTC)", async () => {
    const { runner, calls } = fakeLogcli(await fixture("logs.ndjson"), 6);

    await extractDailyLog(config({ startDate: undefined }), {
      runLogcli: runner,
      s3Client: new S3Client({ region: "eu-west-1" }),
      now: () => new Date("2023-11-15T02:00:00Z"),
    });

    assert.ok(calls[1]!.includes("--from=2023-11-14T00:00:00Z"));
  });

  it("fails without uploading when Loki returns fewer logs than expected", async () => {
    const { runner } = fakeLogcli(await fixture("logs.ndjson"), 7);

    await assert.rejects(
      extractDailyLog(config(), {
        runLogcli: runner,
        s3Client: new S3Client({ region: "eu-west-1" }),
      }),
      /Count mismatch! Loki counts 7 logs, the CSV has 6 rows/,
    );
    assert.equal(s3Mock.commandCalls(PutObjectCommand).length, 0);
    assert.deepEqual(await readdir(workDir), [], "temporary files removed");
  });

  it("accepts missing logs within the tolerance", async () => {
    // 1000 expected, 999 got: 0.1% (1‰) tolerance allows ceil(1000 * 1 / 1000) = 1
    const line = (await fixture("logs.ndjson")).split("\n")[0]!;
    const { runner } = fakeLogcli(`${line}\n`.repeat(999), 1000);

    await extractDailyLog(config({ countTolerancePermille: 1 }), {
      runLogcli: runner,
      s3Client: new S3Client({ region: "eu-west-1" }),
    });
    assert.equal(s3Mock.commandCalls(PutObjectCommand).length, 1);
  });

  it("never tolerates more logs than expected", async () => {
    const { runner } = fakeLogcli(await fixture("logs.ndjson"), 5);

    await assert.rejects(
      extractDailyLog(config({ countTolerancePermille: 1000 }), {
        runLogcli: runner,
        s3Client: new S3Client({ region: "eu-west-1" }),
      }),
      /Count mismatch! Loki counts 5 logs, the CSV has 6 rows/,
    );
  });

  it("keeps a log whose strings contain line separators", async () => {
    // U+2028 and U+2029 are valid unescaped in JSON, but split lines in node:readline
    const line = (await fixture("logs.ndjson")).split("\n")[0]!;
    const log = { ...JSON.parse(line), spName: "a\u2028b\u2029c" };
    const { runner } = fakeLogcli(`${JSON.stringify(log)}\n`, 1);

    await extractDailyLog(config(), {
      runLogcli: runner,
      s3Client: new S3Client({ region: "eu-west-1" }),
    });

    const puts = s3Mock.commandCalls(PutObjectCommand);
    assert.equal(puts.length, 1);
    const csv = Buffer.from(
      puts[0]!.args[0].input.Body as Uint8Array,
    ).toString();
    assert.equal(csv.split("\r\n").length, 3, "header, one row, trailing");
    assert.ok(csv.includes("a\u2028b\u2029c"));
  });

  it("uploads nothing for a day without logs", async () => {
    const { runner } = fakeLogcli("", null);

    await extractDailyLog(config(), {
      runLogcli: runner,
      s3Client: new S3Client({ region: "eu-west-1" }),
    });
    assert.equal(s3Mock.commandCalls(PutObjectCommand).length, 0);
  });

  it("rejects an end date before the start date", async () => {
    const { runner, calls } = fakeLogcli("", null);

    await assert.rejects(
      extractDailyLog(config({ endDate: "2023-11-13" }), {
        runLogcli: runner,
        s3Client: new S3Client({ region: "eu-west-1" }),
      }),
      /End date must be >= start date/,
    );
    assert.equal(calls.length, 0);
  });

  it("rejects an invalid date", async () => {
    const { runner } = fakeLogcli("", null);

    await assert.rejects(
      extractDailyLog(config({ startDate: "2023-02-30" }), {
        runLogcli: runner,
        s3Client: new S3Client({ region: "eu-west-1" }),
      }),
      /START_DATE is not a valid date/,
    );
  });
});
