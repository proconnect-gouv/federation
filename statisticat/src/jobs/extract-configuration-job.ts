import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import {
  parseDocuments,
  type GristTarget,
} from "../extract-configuration/grist-records.ts";
import {
  IDENTITY_PROVIDER_COLLECTION,
  IDENTITY_PROVIDER_COLUMNS,
  IDENTITY_PROVIDER_PROJECTION,
  identityProviderSchema,
  toIdentityProviderRecord,
} from "../extract-configuration/identity-provider.ts";
import {
  SERVICE_PROVIDER_COLLECTION,
  SERVICE_PROVIDER_COLUMNS,
  SERVICE_PROVIDER_PROJECTION,
  serviceProviderSchema,
  toServiceProviderRecord,
} from "../extract-configuration/service-provider.ts";
import { toCsvLine } from "../lib/csv.ts";

/** Folder of the bucket the CSV files are published in. */
const S3_PREFIX = "grist";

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

function toCsv<Column extends string>(
  columns: readonly Column[],
  records: (Record<Column, string> & { UID: string })[],
): string {
  // Sorted to get the same file when nothing changed.
  const sorted = [...records].sort((a, b) => a.UID.localeCompare(b.UID));
  return [
    toCsvLine(columns),
    ...sorted.map((record) => toCsvLine(columns.map((c) => record[c]))),
  ].join("");
}

async function publish(
  name: string,
  csv: string,
  config: ExtractConfigurationConfig,
  s3Client: S3Client,
): Promise<void> {
  const key = `${S3_PREFIX}/${name}`;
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
    {
      name: `fournisseurs-d-identite_k8s-${config.nuboEnv}_${day}.csv`,
      csv: toCsv(
        IDENTITY_PROVIDER_COLUMNS,
        identityProviders.documents.map((idp) =>
          toIdentityProviderRecord(idp, config),
        ),
      ),
    },
    {
      name: `fournisseurs-de-service_k8s-${config.nuboEnv}_${day}.csv`,
      csv: toCsv(
        SERVICE_PROVIDER_COLUMNS,
        serviceProviders.documents.map((sp) =>
          toServiceProviderRecord(sp, config),
        ),
      ),
    },
  ];

  for (const { name, csv } of files) {
    await publish(name, csv, config, deps.s3Client);
  }

  console.log(
    "✅ SUCCESS: configuration CSV files uploaded to S3 successfully",
  );
}
