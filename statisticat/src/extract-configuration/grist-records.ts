/**
 * What the identity providers (`identity-provider.ts`) and the service
 * providers (`service-provider.ts`) share to be written as CSV for Grist.
 *
 * The record transformations are a port of those of the admin
 * `GristPublisherService`: the CSV columns are the ids of the columns of the
 * Grist tables the admin publishes to, so that both feed the same Grist document.
 *
 * Only the fields of the schemas are read from Mongo: secrets
 * (`client_secret`, …) never leave the database.
 */
import { z } from "zod";

/** Folder of the private S3 bucket holding the CSV files for Grist. */
export const GRIST_S3_PREFIX = "grist/";

export interface GristTarget {
  /** `Reseau` column, e.g. "rie". */
  networkName: string;
  /** `Environnement` column, e.g. "production". */
  environmentName: string;
}

/** Mongo projection reading only the fields of a schema. */
export function projectionOf(
  schema: z.ZodObject,
): Readonly<Record<string, 0 | 1>> {
  return {
    _id: 0,
    ...Object.fromEntries(Object.keys(schema.shape).map((field) => [field, 1])),
  };
}

/**
 * Validates the documents of a collection against their schema, the way the
 * admin expects them. Malformed documents are listed rather than skipped: a
 * document missing from the export would be deleted from Grist.
 */
export function parseDocuments<Schema extends z.ZodObject>(
  schema: Schema,
  documents: Record<string, unknown>[],
  idField: string,
): { documents: z.infer<Schema>[]; errors: string[] } {
  const parsed: z.infer<Schema>[] = [];
  const errors: string[] = [];
  for (const document of documents) {
    const result = schema.safeParse(document);
    if (result.success) {
      parsed.push(result.data);
      continue;
    }
    const id = document[idField];
    const name =
      typeof id === "string" ? `${idField} "${id}"` : `no ${idField}`;
    for (const issue of result.error.issues) {
      errors.push(`${name}: ${issue.path.join(".")}: ${issue.message}`);
    }
  }
  return { documents: parsed, errors };
}
