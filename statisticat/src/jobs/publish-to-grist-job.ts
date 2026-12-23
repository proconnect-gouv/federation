import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { parseCsv } from "../lib/csv.ts";
import {
  computeRecordUpdates,
  type GristClient,
  type GristKey,
} from "../lib/grist.ts";
import {
  GRIST_S3_PREFIX,
  IDENTITY_PROVIDER_COLUMNS,
  IDENTITY_PROVIDER_FILE,
  SERVICE_PROVIDER_COLUMNS,
  SERVICE_PROVIDER_FILE,
} from "../publish-to-grist/grist-files.ts";

export interface PublishToGristConfig {
  bucketName: string;
  identityProvidersTableId: string;
  serviceProvidersTableId: string;
  /**
   * Files older than this are deleted without being published: the job runs
   * every hour, so a file left behind, e.g. by a failed deletion on the
   * standby site, never overwrites Grist after a switchover.
   */
  maxFileAgeMs: number;
}

export interface PublishToGristDeps {
  s3Client: S3Client;
  grist: GristClient;
  now?: () => Date;
}

/** `<table>_<network>_<environment>.csv`: only the table is read from the name. */
const FILE_NAME = /^([a-z-]+)_.+\.csv$/;

interface GristFile {
  key: string;
  lastModified: Date | undefined;
}

interface Table {
  tableId: string;
  columns: readonly string[];
}

async function listGristFiles(
  s3Client: S3Client,
  bucketName: string,
): Promise<GristFile[]> {
  const files: GristFile[] = [];
  let token: string | undefined;
  do {
    const page = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: GRIST_S3_PREFIX,
        ContinuationToken: token,
      }),
    );
    for (const { Key, LastModified } of page.Contents ?? []) {
      if (Key?.endsWith(".csv"))
        files.push({ key: Key, lastModified: LastModified });
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return files;
}

/**
 * Deletes the files, then lists the bucket again to check they are gone: S3
 * answers a deletion with success even when nothing was deleted, and a file
 * left behind could be published again after a switchover.
 */
async function deleteFiles(
  s3Client: S3Client,
  bucketName: string,
  keys: string[],
): Promise<void> {
  for (const key of keys) {
    await s3Client.send(
      new DeleteObjectCommand({ Bucket: bucketName, Key: key }),
    );
  }
  const remaining = new Set(
    (await listGristFiles(s3Client, bucketName)).map(({ key }) => key),
  );
  const notDeleted = keys.filter((key) => remaining.has(key));
  if (notDeleted.length > 0) {
    throw new Error(
      `Files still in the bucket after their deletion: ${notDeleted.join(", ")}`,
    );
  }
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
  const now = (deps.now ?? (() => new Date()))();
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

  // Each file holds all the providers of its network and is deleted once
  // published, so that a bucket only holds the edits not published yet: the
  // standby site, whose admin is not edited, has nothing to publish and leaves
  // Grist alone. An edit written while its file is published is deleted with
  // it, and reaches Grist with the next edit.
  const files: { file: GristFile; table: Table }[] = [];
  for (const file of await listGristFiles(deps.s3Client, config.bucketName)) {
    const match = FILE_NAME.exec(file.key.slice(GRIST_S3_PREFIX.length));
    const table = match && tables[match[1] ?? ""];
    if (!table) {
      console.log(`⚠️ Ignoring unexpected file: ${file.key}`);
      continue;
    }
    files.push({ file, table });
  }

  if (files.length === 0) {
    console.log("ℹ️  No file to publish to Grist");
    return;
  }

  const errors: string[] = [];
  for (const { file, table } of files) {
    try {
      const age = now.getTime() - (file.lastModified ?? now).getTime();
      if (age > config.maxFileAgeMs) {
        console.warn(
          `⚠️ Not publishing ${file.key}: written ${Math.round(age / 3_600_000)} hours ago, more than the ${Math.round(config.maxFileAgeMs / 3_600_000)} allowed. Deleting it.`,
        );
      } else {
        await publishFile(file.key, table, config, deps);
      }
      // Only once published: a failed publication is retried by the next run.
      await deleteFiles(deps.s3Client, config.bucketName, [file.key]);
    } catch (error) {
      console.error(`❌ Could not publish ${file.key}:`, error);
      errors.push(`${file.key}: ${(error as Error).message}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Some files were not published:\n${errors.join("\n")}`);
  }
  console.log("✅ SUCCESS: configurations published to Grist");
}
