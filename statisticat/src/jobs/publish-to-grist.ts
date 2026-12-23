import { getOptionalEnv, getRequiredEnv } from "../lib/env.ts";
import { GristClient } from "../lib/grist.ts";
import { createS3Client } from "../lib/s3.ts";
import publishToGrist from "./publish-to-grist-job.ts";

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

  // Same GRIST_* variables as the admin. Grist is reached with fetch, which
  // follows HTTPS_PROXY when NODE_USE_ENV_PROXY=1.
  const grist = new GristClient({
    domain: getRequiredEnv("GRIST_DOMAIN"),
    docId: getRequiredEnv("GRIST_DOC_ID"),
    apiKey: getRequiredEnv("GRIST_API_KEY"),
  });

  await publishToGrist(
    {
      bucketName: getRequiredEnv("PRIVATE_S3_BUCKET_NAME"),
      identityProvidersTableId: getRequiredEnv("GRIST_DOC_IDP_TABLE"),
      serviceProvidersTableId: getRequiredEnv("GRIST_DOC_SP_TABLE"),
      // The job runs every hour: 48 hours leave time to fix a Grist outage
      // before the files kept by the failed publications are dropped.
      maxFileAgeMs: 48 * 3_600_000,
    },
    { s3Client, grist },
  );
}

main().catch((error: unknown) => {
  console.error("❌ Publication failed:", error);
  process.exitCode = 1;
});
