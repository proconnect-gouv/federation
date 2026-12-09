/**
 * Port of the Grist calls and of the record diff of the admin
 * `GristPublisherService`: both must update the Grist tables the same way.
 */

/** Columns identifying a record: a provider of a network and an environment. */
export interface GristKey {
  UID: string;
  Reseau: string;
  Environnement: string;
}

export interface GristRecord<T> {
  id: number;
  fields: T;
}

export interface GristConfig {
  domain: string;
  docId: string;
  apiKey: string;
}

const MAX_RECORDS_PER_REQUEST = 100;

const sameKey = (a: GristKey, b: GristKey): boolean =>
  a.UID === b.UID &&
  a.Reseau === b.Reseau &&
  a.Environnement === b.Environnement;

export function computeRecordUpdates<T extends GristKey>(
  previousRecords: GristRecord<T>[],
  nextRecords: T[],
): { recordIdsToDelete: number[]; recordsToUpsert: T[] } {
  const recordIdsToDelete = previousRecords
    .filter((previous) => !nextRecords.some((n) => sameKey(n, previous.fields)))
    .map((previous) => previous.id);

  const recordsToUpsert = nextRecords.filter((next) => {
    const previous = previousRecords.find((p) => sameKey(p.fields, next));
    return (
      !previous ||
      (Object.keys(next) as (keyof T)[]).some(
        (key) => next[key] !== previous.fields[key],
      )
    );
  });

  return { recordIdsToDelete, recordsToUpsert };
}

export class GristClient {
  private readonly config: GristConfig;
  private readonly fetch: typeof fetch;

  constructor(config: GristConfig, fetchImpl: typeof fetch = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
  }

  private url(tableId: string, suffix = ""): string {
    return `https://${this.config.domain}/api/docs/${this.config.docId}/tables/${tableId}/records${suffix}`;
  }

  private async request(
    url: string,
    init: { method: string; body?: unknown },
    errorPrefix: string,
  ): Promise<unknown> {
    const response = await this.fetch(url, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        ...(init.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    if (!response.ok) {
      throw new Error(
        `${errorPrefix}: ${response.statusText} (${await response.text()})`,
      );
    }
    return response.json();
  }

  async getRecords<T>(
    tableId: string,
    filter: Record<string, string[]>,
  ): Promise<GristRecord<T>[]> {
    const query = new URLSearchParams({ filter: JSON.stringify(filter) });
    const data = (await this.request(
      `${this.url(tableId)}?${query.toString()}`,
      { method: "GET" },
      "Could not fetch Grist records",
    )) as { records?: unknown } | null;
    if (!Array.isArray(data?.records)) {
      throw new Error(
        `Unexpected Grist records response shape for table ${tableId}: ${JSON.stringify(data)}`,
      );
    }
    return data.records as GristRecord<T>[];
  }

  async deleteRecords(tableId: string, recordIds: number[]): Promise<void> {
    if (recordIds.length === 0) return;
    await this.request(
      this.url(tableId, "/delete"),
      { method: "POST", body: recordIds },
      "Could not delete Grist records",
    );
  }

  async upsertRecords<T extends GristKey>(
    tableId: string,
    records: T[],
  ): Promise<void> {
    for (let i = 0; i < records.length; i += MAX_RECORDS_PER_REQUEST) {
      const chunk = records.slice(i, i + MAX_RECORDS_PER_REQUEST);
      await this.request(
        this.url(tableId),
        {
          method: "PUT",
          body: {
            records: chunk.map((record) => ({
              fields: record,
              require: {
                UID: record.UID,
                Reseau: record.Reseau,
                Environnement: record.Environnement,
              },
            })),
          },
        },
        "Could not update Grist",
      );
    }
  }
}
