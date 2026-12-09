import { getOptionalEnv, getRequiredEnv } from "../lib/env.ts";
import { createMongoClientFromEnv } from "../lib/mongo.ts";
import { createS3Client } from "../lib/s3.ts";
import extractConfiguration from "./extract-configuration-job.ts";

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

  const { client, database } = createMongoClientFromEnv();
  try {
    const db = client.db(database);
    await extractConfiguration(
      {
        networkName: getRequiredEnv("GRIST_NETWORK_NAME"),
        environmentName: getRequiredEnv("GRIST_ENVIRONMENT_NAME"),
        nuboEnv: getRequiredEnv("NUBO_ENV"),
        bucketName: getRequiredEnv("PRIVATE_S3_BUCKET_NAME"),
      },
      {
        loadDocuments: (collection, projection) =>
          db.collection(collection).find({}, { projection }).toArray(),
        s3Client,
      },
    );
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error("❌ Extraction failed:", error);
  process.exitCode = 1;
});
