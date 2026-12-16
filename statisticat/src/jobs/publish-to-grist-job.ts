import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { GRIST_S3_PREFIX } from "../extract-configuration/grist-records.ts";
import {
  IDENTITY_PROVIDER_COLUMNS,
  IDENTITY_PROVIDER_FILE,
} from "../extract-configuration/identity-provider.ts";
import {
  SERVICE_PROVIDER_COLUMNS,
  SERVICE_PROVIDER_FILE,
} from "../extract-configuration/service-provider.ts";
import { parseCsv } from "../lib/csv.ts";
import {
  computeRecordUpdates,
  type GristClient,
  type GristKey,
} from "../lib/grist.ts";

export interface PublishToGristConfig {
  bucketName: string;
  identityProvidersTableId: string;
  serviceProvidersTableId: string;
}

export interface PublishToGristDeps {
  s3Client: S3Client;
  grist: GristClient;
}

const FILE_NAME = /^([a-z-]+)_k8s-([a-z0-9]+)_(\d{8})\.csv$/;

interface Table {
  tableId: string;
  columns: readonly string[];
}

async function listGristFiles(
  s3Client: S3Client,
  bucketName: string,
): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const page = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: GRIST_S3_PREFIX,
        ContinuationToken: token,
      }),
    );
    for (const { Key } of page.Contents ?? []) {
      if (Key?.endsWith(".csv")) keys.push(Key);
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

async function readRecords(
  s3Client: S3Client,
  bucketName: string,
  key: string,
  columns: readonly string[],
): Promise<GristKey[]> {
  const object = await s3Client.send(
    new GetObjectCommand({ Bucket: bucketName, Key: key }),
  );
  const text = await object.Body?.transformToString("utf8");
  if (!text) throw new Error(`Empty or missing file: ${key}`);

  const [header, ...rows] = parseCsv(text);
  if (header?.join(",") !== columns.join(",")) {
    throw new Error(`Unexpected columns in ${key}: ${header?.join(",")}`);
  }
  return rows.map((row) => {
    if (row.length !== columns.length) {
      throw new Error(`Unexpected row length in ${key}: ${row.length}`);
    }
    return Object.fromEntries(
      columns.map((column, i) => [column, row[i] ?? ""]),
    ) as unknown as GristKey;
  });
}

/** Replaces the rows of the network and environment of the file in Grist. */
async function publishFile(
  key: string,
  table: Table,
  config: PublishToGristConfig,
  deps: PublishToGristDeps,
): Promise<void> {
  const records = await readRecords(
    deps.s3Client,
    config.bucketName,
    key,
    table.columns,
  );
  const first = records[0];
  // An empty file would wipe the rows of its network from Grist.
  if (!first) throw new Error(`No record in ${key}`);
  const { Reseau, Environnement } = first;
  if (
    !Reseau ||
    !Environnement ||
    records.some(
      (r) => r.Reseau !== Reseau || r.Environnement !== Environnement,
    )
  ) {
    throw new Error(`${key} must hold a single Reseau and Environnement`);
  }

  const previous = await deps.grist.getRecords<GristKey>(table.tableId, {
    Reseau: [Reseau],
    Environnement: [Environnement],
  });
  const { recordIdsToDelete, recordsToUpsert } = computeRecordUpdates(
    previous,
    records,
  );
  console.log(
    `${key} (${Reseau}, ${Environnement}): ${recordsToUpsert.length} to add or update, ${recordIdsToDelete.length} to delete`,
  );
  await deps.grist.deleteRecords(table.tableId, recordIdsToDelete);
  await deps.grist.upsertRecords(table.tableId, recordsToUpsert);
}

export default async function publishToGrist(
  config: PublishToGristConfig,
  deps: PublishToGristDeps,
): Promise<void> {
  console.log("📤 Publishing the configurations to Grist...");
  const tables: Record<string, Table> = {
    [IDENTITY_PROVIDER_FILE]: {
      tableId: config.identityProvidersTableId,
      columns: IDENTITY_PROVIDER_COLUMNS,
    },
    [SERVICE_PROVIDER_FILE]: {
      tableId: config.serviceProvidersTableId,
      columns: SERVICE_PROVIDER_COLUMNS,
    },
  };

  // Several days may be waiting (e.g. Grist was down): only the latest file
  // of a table and a stack is published, the older ones are just deleted.
  const groups = new Map<string, { table: Table; keys: string[] }>();
  for (const key of await listGristFiles(deps.s3Client, config.bucketName)) {
    const match = FILE_NAME.exec(key.slice(GRIST_S3_PREFIX.length));
    const table = match && tables[match[1] ?? ""];
    if (!match || !table) {
      console.log(`⚠️ Ignoring unexpected file: ${key}`);
      continue;
    }
    const group = `${match[1]}_${match[2]}`;
    const entry = groups.get(group) ?? { table, keys: [] };
    entry.keys.push(key);
    groups.set(group, entry);
  }

  if (groups.size === 0) {
    console.log("ℹ️  No file to publish to Grist");
    return;
  }

  const errors: string[] = [];
  for (const { table, keys } of groups.values()) {
    keys.sort();
    const latest = keys.at(-1) as string;
    try {
      await publishFile(latest, table, config, deps);
      // Kept on failure, to be published by the next run.
      for (const key of keys) {
        await deps.s3Client.send(
          new DeleteObjectCommand({ Bucket: config.bucketName, Key: key }),
        );
      }
    } catch (error) {
      console.error(`❌ Could not publish ${latest}:`, error);
      errors.push(`${latest}: ${(error as Error).message}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Some files were not published:\n${errors.join("\n")}`);
  }
  console.log("✅ SUCCESS: configurations published to Grist");
}
