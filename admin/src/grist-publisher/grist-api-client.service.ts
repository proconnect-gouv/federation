import { Injectable } from "@nestjs/common";
import { chunk } from "lodash";
import { ConfigService } from "nestjs-config";
import { LoggerService } from "../logger/logger.service";
import { GristRecord } from "./interface/grist-record.interface";

/**
 * The edits of the providers wait for their publication: an unreachable Grist
 * only delays them by this much per request before the error shows.
 */
const GRIST_REQUEST_TIMEOUT_MS = 10_000;

/**
 * Publishes the records to the Grist API: the rows of Grist are read and
 * compared, and only the differences are sent.
 */
@Injectable()
export class GristApiClientService {
  constructor(
    private readonly logger: LoggerService,
    private readonly config: ConfigService,
  ) {}

  async publish<
    providerT extends { UID: string; Reseau: string; Environnement: string },
  >(tableId: string, nextRecords: providerT[]): Promise<void> {
    const previousRecords =
      await this.getProviderRecordsFromGrist<providerT>(tableId);
    const updates = this.computeRecordUpdates(previousRecords, nextRecords);
    await this.sendRecordUpdates(updates, tableId);
  }

  private computeRecordUpdates<
    providerT extends { UID: string; Reseau: string; Environnement: string },
  >(
    previousGristRecords: GristRecord<providerT>[] = [],
    nextProviderRecords: providerT[] = [],
  ) {
    const recordIdsToDelete: number[] = [];
    const recordsToUpsert: providerT[] = [];
    for (const previousProviderRecord of previousGristRecords) {
      const stillExists = nextProviderRecords.some(
        (nextRecord) =>
          nextRecord.UID === previousProviderRecord.fields.UID &&
          nextRecord.Reseau === previousProviderRecord.fields.Reseau &&
          nextRecord.Environnement ===
            previousProviderRecord.fields.Environnement,
      );
      if (!stillExists) {
        this.logger.info(
          `Deleting record: ${previousProviderRecord.fields.UID}`,
        );
        recordIdsToDelete.push(previousProviderRecord.id);
      }
    }

    for (const nextProviderRecord of nextProviderRecords) {
      const previousRecord = previousGristRecords.find(
        (prevRecord) =>
          prevRecord.fields.UID === nextProviderRecord.UID &&
          prevRecord.fields.Reseau === nextProviderRecord.Reseau &&
          prevRecord.fields.Environnement === nextProviderRecord.Environnement,
      );
      if (!previousRecord) {
        this.logger.info(`Adding record: ${nextProviderRecord.UID}`);

        recordsToUpsert.push(nextProviderRecord);
      } else {
        const hasChanges = Object.keys(nextProviderRecord).some(
          (key) =>
            nextProviderRecord[key as keyof providerT] !==
            previousRecord.fields[key as keyof providerT],
        );
        if (hasChanges) {
          this.logger.info(`Updating record: ${nextProviderRecord.UID}`);

          recordsToUpsert.push(nextProviderRecord);
        }
      }
    }

    return { recordIdsToDelete, recordsToUpsert };
  }

  private async sendRecordUpdates<
    providerT extends { UID: string; Reseau: string; Environnement: string },
  >(
    {
      recordIdsToDelete,
      recordsToUpsert,
    }: {
      recordIdsToDelete: number[];
      recordsToUpsert: providerT[];
    },
    tableId: string,
  ): Promise<void> {
    const results = await Promise.all([
      this.deleteGristRecords(recordIdsToDelete, tableId),
      this.upsertGristRecords(recordsToUpsert, tableId),
    ]);

    const errors = results
      .filter((result) => !result.ok)
      .map((e: { ok: false; error: string }) => e.error);
    if (errors.length > 0) {
      throw new Error(errors.join("\n"));
    }
  }

  private async getProviderRecordsFromGrist<providerT>(
    tableId: string,
  ): Promise<GristRecord<providerT>[]> {
    const {
      gristDomain,
      gristDocId,
      gristApiKey,
      gristNetworkName,
      gristEnvironmentName,
    } = this.config.get("grist");
    const gristDocUrl = `https://${gristDomain}/api/docs/${gristDocId}/tables/${tableId}/records`;
    const queryParams = new URLSearchParams({
      filter: JSON.stringify({
        Reseau: [gristNetworkName],
        Environnement: [gristEnvironmentName],
      }),
    });
    const response = await fetch(`${gristDocUrl}?${queryParams.toString()}`, {
      method: "GET",
      signal: AbortSignal.timeout(GRIST_REQUEST_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${gristApiKey}`,
      },
    });
    if (!response.ok) {
      const responseText = await response.text();
      throw new Error(
        `Could not fetch Grist records: ${response.statusText} (${responseText})`,
      );
    }
    const data = await response.json();
    if (!Array.isArray(data?.records)) {
      throw new Error(
        `Unexpected Grist records response shape for table ${tableId}: ${JSON.stringify(data)}`,
      );
    }

    return data.records as GristRecord<providerT>[];
  }

  private async deleteGristRecords(
    recordIds: number[],
    tableId: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (recordIds.length === 0) {
      return { ok: true };
    }
    const { gristDomain, gristDocId, gristApiKey } = this.config.get("grist");
    const gristDocUrl = `https://${gristDomain}/api/docs/${gristDocId}/tables/${tableId}/records/delete`;
    try {
      const deleteResponse = await fetch(`${gristDocUrl}`, {
        method: "POST",
        signal: AbortSignal.timeout(GRIST_REQUEST_TIMEOUT_MS),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${gristApiKey}`,
        },
        body: JSON.stringify(recordIds),
      });
      if (deleteResponse.ok) {
        return { ok: true };
      } else {
        const responseText = await deleteResponse.text();
        const errorMessage = `Could not delete Grist records: ${deleteResponse.statusText} (${responseText})`;

        this.logger.error(errorMessage);
        return { ok: false, error: errorMessage };
      }
    } catch (error: any) {
      this.logger.error(error);
      const errorMessage = `Could not delete Grist records: ${error.message}`;
      return { ok: false, error: errorMessage };
    }
  }

  private async upsertGristRecords<
    providerT extends { UID: string; Reseau: string; Environnement: string },
  >(
    records: providerT[],
    tableId: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (records.length === 0) {
      return { ok: true };
    }
    const MAX_RECORDS_PER_REQUEST = 100;
    const { gristDomain, gristDocId, gristApiKey } = this.config.get("grist");
    const gristDocUrl = `https://${gristDomain}/api/docs/${gristDocId}/tables/${tableId}/records`;
    const recordUpdates = records.map((record) => ({
      fields: record,
      require: {
        UID: record.UID,
        Reseau: record.Reseau,
        Environnement: record.Environnement,
      },
    }));

    const recordUpdatesChunks = chunk(recordUpdates, MAX_RECORDS_PER_REQUEST);
    for (const recordUpdatesChunk of recordUpdatesChunks) {
      const result = await this.performGristUpsertRequest<providerT>({
        gristDocUrl,
        gristApiKey,
        recordUpdates: recordUpdatesChunk,
      });
      if (!result.ok) {
        return result;
      }
    }

    return { ok: true };
  }

  private async performGristUpsertRequest<providerT>({
    gristDocUrl,
    gristApiKey,
    recordUpdates,
  }: {
    gristDocUrl: string;
    gristApiKey: string;
    recordUpdates: Array<{
      fields: providerT;
      require: { UID: string; Reseau: string; Environnement: string };
    }>;
  }): Promise<{ ok: true } | { ok: false; error: string }> {
    this.logger.info(`Upserting ${recordUpdates.length} records to Grist...`);
    try {
      const response = await fetch(gristDocUrl, {
        method: "PUT",
        signal: AbortSignal.timeout(GRIST_REQUEST_TIMEOUT_MS),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${gristApiKey}`,
        },
        body: JSON.stringify({ records: recordUpdates }),
      });

      if (response.ok) {
        return { ok: true };
      } else {
        const responseText = await response.text();
        const errorMessage = `Could not update Grist: ${response.statusText} (${responseText})`;
        this.logger.error(errorMessage);
        return { ok: false, error: errorMessage };
      }
    } catch (error: any) {
      this.logger.error(error);
      const errorMessage = `Could not update Grist: ${error.message}`;
      return { ok: false, error: errorMessage };
    }
  }
}
