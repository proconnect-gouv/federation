import { Injectable } from "@nestjs/common";
import { chunk } from "lodash";
import { ConfigService } from "nestjs-config";
import { IdentityProviderFromDb } from "../identity-provider/identity-provider.mongodb.entity";
import { LoggerService } from "../logger/logger.service";
import { ServiceProviderFromDb } from "../service-provider/service-provider.mongodb.entity";
import { toGristCsv } from "./grist-csv";
import {
  GristTarget,
  IDENTITY_PROVIDER_GRIST_COLUMNS,
  SERVICE_PROVIDER_GRIST_COLUMNS,
  toIdentityProviderGristRecord,
  toServiceProviderGristRecord,
} from "./grist-records";
import { GristS3UploaderService } from "./grist-s3-uploader.service";
import { GristRecord } from "./interface/grist-record.interface";
import { IdentityProviderGristRecord } from "./interface/identity-provider-grist-record.interface";
import { ServiceProviderGristRecord } from "./interface/service-provider-grist-record.interface";

/**
 * The edits of the providers wait for their publication: an unreachable Grist
 * only delays them by this much per request before the error shows.
 */
const GRIST_REQUEST_TIMEOUT_MS = 10_000;

/**
 * Publishes all the providers of the network after each edit:
 * - to the Grist API: the rows of Grist are read and compared, and only the
 *   differences are sent;
 * - to the S3 bucket: the CSV file is written without any comparison, which
 *   is cheap (one small file, overwritten) and simpler: the
 *   `publish-to-grist` job of `statisticat` compares it with Grist, and
 *   writes nothing when they match.
 */
@Injectable()
export class GristPublisherService {
  constructor(
    private readonly logger: LoggerService,
    private readonly config: ConfigService,
    private readonly s3Uploader: GristS3UploaderService,
  ) {}

  async publishServiceProviders(
    serviceProviders: ServiceProviderFromDb[],
  ): Promise<{ ok: true }> {
    if (!this.isPublicationConfigured()) {
      return { ok: true };
    }

    const target = this.getGristTarget();
    const nextServiceProviderRecords = serviceProviders.map((serviceProvider) =>
      toServiceProviderGristRecord(serviceProvider, target),
    );

    if (this.isS3Publication()) {
      await this.s3Uploader.upload(
        this.csvFileName("fournisseurs-de-service", target),
        toGristCsv(SERVICE_PROVIDER_GRIST_COLUMNS, nextServiceProviderRecords),
      );
      return { ok: true };
    }

    const { gristServiceProvidersTableId } = this.config.get("grist");

    const previousServiceProviderRecords =
      await this.getProviderRecordsFromGrist<ServiceProviderGristRecord>(
        gristServiceProvidersTableId,
      );

    const { recordIdsToDelete, recordsToUpsert } = this.computeRecordUpdates(
      previousServiceProviderRecords,
      nextServiceProviderRecords,
    );

    return this.publish(
      { recordIdsToDelete, recordsToUpsert },
      gristServiceProvidersTableId,
    );
  }

  async publishIdentityProviders(
    identityProviders: IdentityProviderFromDb[],
  ): Promise<{ ok: true }> {
    if (!this.isPublicationConfigured()) {
      return { ok: true };
    }

    const target = this.getGristTarget();
    const nextIdentityProviderRecords = identityProviders.map(
      (identityProvider) =>
        toIdentityProviderGristRecord(identityProvider, target),
    );

    if (this.isS3Publication()) {
      await this.s3Uploader.upload(
        this.csvFileName("fournisseurs-d-identite", target),
        toGristCsv(
          IDENTITY_PROVIDER_GRIST_COLUMNS,
          nextIdentityProviderRecords,
        ),
      );
      return { ok: true };
    }

    const { gristIdentityProvidersTableId } = this.config.get("grist");

    const previousIdentityProviderRecords =
      await this.getProviderRecordsFromGrist<IdentityProviderGristRecord>(
        gristIdentityProvidersTableId,
      );

    const { recordIdsToDelete, recordsToUpsert } = this.computeRecordUpdates(
      previousIdentityProviderRecords,
      nextIdentityProviderRecords,
    );

    return this.publish(
      { recordIdsToDelete, recordsToUpsert },
      gristIdentityProvidersTableId,
    );
  }

  /**
   * False when the providers are published nowhere: Grist API without
   * GRIST_DOMAIN, as on the local stacks.
   */
  private isPublicationConfigured(): boolean {
    return (
      this.isS3Publication() || Boolean(this.config.get("grist").gristDomain)
    );
  }

  private getGristTarget(): GristTarget {
    const { gristNetworkName, gristEnvironmentName } = this.config.get("grist");
    return {
      networkName: gristNetworkName,
      environmentName: gristEnvironmentName,
    };
  }

  /**
   * A configuration error is thrown at publication time, like the Grist API
   * errors: the admin shows it after the edit, which is saved anyway.
   */
  private isS3Publication(): boolean {
    const grist = this.config.get("grist");
    const target = grist.gristPublicationTarget;
    if (target === "api") {
      return false;
    }
    if (!target) {
      throw new Error('GRIST_PUBLICATION_TARGET must be set to "api" or "s3"');
    }
    if (target !== "s3") {
      throw new Error(
        `GRIST_PUBLICATION_TARGET must be "api" or "s3", not "${target}"`,
      );
    }
    const missing = [
      ["GRIST_NETWORK_NAME", grist.gristNetworkName],
      ["GRIST_ENVIRONMENT_NAME", grist.gristEnvironmentName],
      ["PRIVATE_S3_ENDPOINT", grist.s3?.endpoint],
      ["PRIVATE_S3_REGION", grist.s3?.region],
      ["PRIVATE_S3_BUCKET_NAME", grist.s3?.bucketName],
      ["PRIVATE_NETWORK_S3_ACCESS_KEY_ID", grist.s3?.accessKeyId],
      ["PRIVATE_NETWORK_S3_SECRET_ACCESS_KEY", grist.s3?.secretAccessKey],
    ]
      .filter(([, value]) => !value)
      .map(([name]) => name);
    if (missing.length > 0) {
      throw new Error(
        `GRIST_PUBLICATION_TARGET is "s3" but these variables are missing: ${missing.join(", ")}`,
      );
    }
    return true;
  }

  /**
   * One file per table, network and environment, overwritten at each
   * publication: each file holds all the providers, so the last one is enough.
   */
  private csvFileName(table: string, target: GristTarget): string {
    return `${table}_${target.networkName}_${target.environmentName}.csv`;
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

  private async publish<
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
  ): Promise<{ ok: true }> {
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

    return { ok: true };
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
