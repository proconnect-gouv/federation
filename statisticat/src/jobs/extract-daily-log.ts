import { getOptionalEnv, getRequiredEnv } from "../lib/env.ts";
import { runLogcli } from "../lib/logcli.ts";
import { createS3Client } from "../lib/s3.ts";
import extractDailyLog from "./extract-daily-log-job.ts";

function parseTolerance(value: string | undefined): number {
  const raw = value ?? "0";
  if (!/^\d+$/.test(raw)) {
    throw new Error(
      "COUNT_TOLERANCE_PERCENT must be a non-negative integer (tenths of percent: 1=0.1, 2=0.2, 10=1.0)",
    );
  }
  return Number(raw);
}

async function main(): Promise<void> {
  const s3Client = createS3Client({
    endpoint: getRequiredEnv("PRIVATE_S3_ENDPOINT"),
    region: getRequiredEnv("PRIVATE_S3_REGION"),
    forcePathStyle: process.env["S3_FORCE_PATH_STYLE"] === "true",
    accessKeyId: getRequiredEnv("PRIVATE_NETWORK_S3_ACCESS_KEY_ID"),
    secretAccessKey: getRequiredEnv("PRIVATE_NETWORK_S3_SECRET_ACCESS_KEY"),
    proxyUrl: getOptionalEnv("PRIVATE_S3_PROXY_URL"),
    checksumsWhenRequired: true,
  });

  await extractDailyLog(
    {
      startDate: getOptionalEnv("START_DATE"),
      endDate: getOptionalEnv("END_DATE"),
      countTolerancePermille: parseTolerance(
        getOptionalEnv("COUNT_TOLERANCE_PERCENT"),
      ),
      platform: process.env["PLATFORM"] ?? "",
      nuboEnv: getRequiredEnv("NUBO_ENV"),
      salt: getRequiredEnv("STATS_LOG_TO_CSV_SALT"),
      bucketName: getRequiredEnv("PRIVATE_S3_BUCKET_NAME"),
      workDir: getOptionalEnv("WORK_DIR") ?? "/tmp/output",
    },
    { runLogcli, s3Client },
  );
}

main().catch((error: unknown) => {
  console.error("❌ Extraction failed:", error);
  process.exitCode = 1;
});
