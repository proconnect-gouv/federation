import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import {
  GRIST_S3_PREFIX,
  parseDocuments,
  type GristTarget,
} from "../extract-configuration/grist-records.ts";
import {
  IDENTITY_PROVIDER_COLLECTION,
  IDENTITY_PROVIDER_COLUMNS,
  IDENTITY_PROVIDER_FILE,
  IDENTITY_PROVIDER_PROJECTION,
  identityProviderSchema,
  toIdentityProviderRecord,
} from "../extract-configuration/identity-provider.ts";
import {
  SERVICE_PROVIDER_COLLECTION,
  SERVICE_PROVIDER_COLUMNS,
  SERVICE_PROVIDER_FILE,
  SERVICE_PROVIDER_PROJECTION,
  serviceProviderSchema,
  toServiceProviderRecord,
} from "../extract-configuration/service-provider.ts";
import { toCsvLine } from "../lib/csv.ts";

export interface ExtractConfigurationConfig extends GristTarget {
  nuboEnv: string;
  bucketName: string;
}

/** Reads the documents of a collection, restricted to the given projection. */
export type DocumentLoader = (
  collection: string,
  projection: Readonly<Record<string, 0 | 1>>,
) => Promise<Record<string, unknown>[]>;

export interface ExtractConfigurationDeps {
  loadDocuments: DocumentLoader;
  s3Client: S3Client;
  now?: () => Date;
}

/** Number of data rows logged in the summary of each CSV file. */
const SAMPLE_ROWS = 2;

interface CsvFile {
  name: string;
  header: string;
  /** Data rows, sorted by UID, as written in the CSV. */
  rows: string[];
  /** Number of rows whose `Actif` column is `Oui`. */
  active: number;
}

function toCsvFile<Column extends string>(
  name: string,
  columns: readonly Column[],
  records: (Record<Column, string> & { UID: string; Actif: string })[],
): CsvFile {
  // Sorted to get the same file when nothing changed.
  const sorted = [...records].sort((a, b) => a.UID.localeCompare(b.UID));
  return {
    name,
    header: toCsvLine(columns),
    rows: sorted.map((record) => toCsvLine(columns.map((c) => record[c]))),
    active: sorted.filter((record) => record.Actif === "Oui").length,
  };
}

/** One log line per CSV row, even when a quoted cell holds line breaks. */
const toLogLine = (csvLine: string): string =>
  csvLine.trimEnd().replaceAll("\r", "\\r").replaceAll("\n", "\\n");

/** Logs what the CSV looks like, so its format can be checked from the job logs. */
function logCsvSummary(file: CsvFile, size: number): void {
  const samples = file.rows.slice(0, SAMPLE_ROWS);
  console.log(`📄 CSV summary of ${file.name} (${size} bytes):`);
  console.log(`  Header: ${toLogLine(file.header)}`);
  console.log(`  Data rows: ${file.rows.length}`);
  console.log(
    `  Active: ${file.active}, inactive: ${file.rows.length - file.active}`,
  );
  console.log(`  First ${samples.length} rows (line breaks shown as \\n):`);
  for (const sample of samples) console.log(`    ${toLogLine(sample)}`);
}

async function publish(
  file: CsvFile,
  config: ExtractConfigurationConfig,
  s3Client: S3Client,
): Promise<void> {
  const csv = file.header + file.rows.join("");
  logCsvSummary(file, Buffer.byteLength(csv));
  const key = `${GRIST_S3_PREFIX}${file.name}`;
  console.log(`Sending ${key} to S3 bucket ${config.bucketName}`);
  await new Upload({
    client: s3Client,
    params: {
      Bucket: config.bucketName,
      Key: key,
      Body: csv,
      ContentType: "text/csv",
    },
  }).done();
}

export default async function extractConfiguration(
  config: ExtractConfigurationConfig,
  deps: ExtractConfigurationDeps,
): Promise<void> {
  console.log(
    "🗂️ Extracting the identity and service provider configurations for Grist...",
  );
  const day = (deps.now ?? (() => new Date()))()
    .toISOString()
    .slice(0, 10)
    .replaceAll("-", "");

  const identityProviderDocuments = await deps.loadDocuments(
    IDENTITY_PROVIDER_COLLECTION,
    IDENTITY_PROVIDER_PROJECTION,
  );
  const serviceProviderDocuments = await deps.loadDocuments(
    SERVICE_PROVIDER_COLLECTION,
    SERVICE_PROVIDER_PROJECTION,
  );
  console.log(
    `Found ${identityProviderDocuments.length} identity providers and ${serviceProviderDocuments.length} service providers`,
  );

  // An empty export would wipe the rows of this network from Grist.
  if (
    identityProviderDocuments.length === 0 ||
    serviceProviderDocuments.length === 0
  ) {
    throw new Error(
      "No configuration found, refusing to publish an empty export",
    );
  }

  // Checked before anything is published: a skipped document would be
  // deleted from Grist, so every malformed one is listed and nothing is sent.
  const identityProviders = parseDocuments(
    identityProviderSchema,
    identityProviderDocuments,
    "uid",
  );
  const serviceProviders = parseDocuments(
    serviceProviderSchema,
    serviceProviderDocuments,
    "key",
  );
  const errors = [
    ...identityProviders.errors.map(
      (error) => `${IDENTITY_PROVIDER_COLLECTION} ${error}`,
    ),
    ...serviceProviders.errors.map(
      (error) => `${SERVICE_PROVIDER_COLLECTION} ${error}`,
    ),
  ];
  if (errors.length > 0) {
    throw new Error(
      `Malformed documents, nothing published:\n${errors.join("\n")}`,
    );
  }

  const files = [
    toCsvFile(
      `${IDENTITY_PROVIDER_FILE}_k8s-${config.nuboEnv}_${day}.csv`,
      IDENTITY_PROVIDER_COLUMNS,
      identityProviders.documents.map((idp) =>
        toIdentityProviderRecord(idp, config),
      ),
    ),
    toCsvFile(
      `${SERVICE_PROVIDER_FILE}_k8s-${config.nuboEnv}_${day}.csv`,
      SERVICE_PROVIDER_COLUMNS,
      serviceProviders.documents.map((sp) =>
        toServiceProviderRecord(sp, config),
      ),
    ),
  ];

  for (const file of files) {
    await publish(file, config, deps.s3Client);
  }

  console.log(
    "✅ SUCCESS: configuration CSV files uploaded to S3 successfully",
  );
}
