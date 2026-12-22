import { Injectable } from "@nestjs/common";
import { chunk, isString } from "lodash";
import { ConfigService } from "nestjs-config";
import { IdentityProviderFromDb } from "../identity-provider/identity-provider.mongodb.entity";
import { LoggerService } from "../logger/logger.service";
import { ServiceProviderFromDb } from "../service-provider/service-provider.mongodb.entity";
import {
  findMalformedIdentityProviders,
  findMalformedServiceProviders,
} from "./grist-records";
import { GristRecord } from "./interface/grist-record.interface";
import { IdentityProviderGristRecord } from "./interface/identity-provider-grist-record.interface";
import { ServiceProviderGristRecord } from "./interface/service-provider-grist-record.interface";

/**
 * The edits of the providers wait for their publication: an unreachable Grist
 * only delays them by this much per request before the error shows.
 */
const GRIST_REQUEST_TIMEOUT_MS = 10_000;

@Injectable()
export class GristPublisherService {
  constructor(
    private readonly logger: LoggerService,
    private readonly config: ConfigService,
  ) {}

  async publishServiceProviders(
    serviceProviders: ServiceProviderFromDb[],
  ): Promise<{ ok: true }> {
    const { gristDomain, gristServiceProvidersTableId } =
      this.config.get("grist");
    if (!gristDomain) {
      return { ok: true };
    }
    this.assertPublishable(
      "service providers",
      serviceProviders,
      findMalformedServiceProviders(serviceProviders),
    );

    const previousServiceProviderRecords =
      await this.getProviderRecordsFromGrist<ServiceProviderGristRecord>(
        gristServiceProvidersTableId,
      );

    const nextServiceProviderRecords = serviceProviders.map((serviceProvider) =>
      this.transformServiceProviderToGristRecord(serviceProvider),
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
    const { gristDomain, gristIdentityProvidersTableId } =
      this.config.get("grist");
    if (!gristDomain) {
      return { ok: true };
    }
    this.assertPublishable(
      "identity providers",
      identityProviders,
      findMalformedIdentityProviders(identityProviders),
    );

    const previousIdentityProviderRecords =
      await this.getProviderRecordsFromGrist<IdentityProviderGristRecord>(
        gristIdentityProvidersTableId,
      );

    const nextIdentityProviderRecords = identityProviders.map(
      (identityProvider) =>
        this.transformIdentityProviderToGristRecord(identityProvider),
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
   * The publication replaces all the rows of the network and environment:
   * an empty list would delete them all, and a skipped document would delete
   * its row, so both are refused, and Grist keeps its rows. If all the
   * providers were deleted by mistake, their rows stay in Grist as the last
   * trace of what existed.
   */
  private assertPublishable(
    label: string,
    providers: unknown[],
    malformedDocuments: string[],
  ): void {
    if (providers.length === 0) {
      throw new Error(
        `No ${label} to publish: Grist keeps the ${label} of the network and is no longer up to date`,
      );
    }
    if (malformedDocuments.length > 0) {
      throw new Error(
        `Refusing to publish the ${label}, Grist is no longer up to date. Malformed documents (${malformedDocuments.length}):\n${malformedDocuments.join("\n")}`,
      );
    }
  }

  private transformIdentityProviderToGristRecord(
    identityProviderFromDb: IdentityProviderFromDb,
  ): IdentityProviderGristRecord {
    const { gristNetworkName, gristEnvironmentName } = this.config.get("grist");

    return {
      Reseau: gristNetworkName,
      Environnement: gristEnvironmentName,
      UID: identityProviderFromDb.uid,
      Titre: identityProviderFromDb.title,
      Actif: identityProviderFromDb.active ? "Oui" : "Non",
      URL_de_decouverte: isString(identityProviderFromDb.discoveryUrl)
        ? identityProviderFromDb.discoveryUrl
        : "",
      Liste_des_FQDN: identityProviderFromDb.attachedEmailDomains.join("\n"),
      SIRET_par_defaut: identityProviderFromDb.siret || "",
      Alg_ID_token: identityProviderFromDb.id_token_signed_response_alg || "",
      Alg_userinfo: identityProviderFromDb.userinfo_signed_response_alg || "",
      Routage_active: identityProviderFromDb.isRoutingEnabled ? "Oui" : "Non",
      Adresse_e_mail_de_support: identityProviderFromDb.supportEmail || "",
      Utilisation_de_l_hyyyperbridge: identityProviderFromDb.useTheHyyyperbridge
        ? "Oui"
        : "Non",
      Entra_ID: identityProviderFromDb.isEntraID ? "Oui" : "Non",
      MFA_compliant: identityProviderFromDb.isMfaCompliant ? "Oui" : "Non",
      MFA_compliance_note: identityProviderFromDb.mfaComplianceNote || "",
    };
  }

  private transformServiceProviderToGristRecord(
    serviceProvider: ServiceProviderFromDb,
  ): ServiceProviderGristRecord {
    const { gristNetworkName, gristEnvironmentName } = this.config.get("grist");
    return {
      Reseau: gristNetworkName,
      Environnement: gristEnvironmentName,
      UID: serviceProvider.key,
      Nom: serviceProvider.name,
      Actif: serviceProvider.active ? "Oui" : "Non",
      Accepte_le_prive: serviceProvider.type === "private" ? "Oui" : "Non",
      Liste_des_URL_de_callback: serviceProvider.redirect_uris.join("\n"),
      Liste_des_URL_de_logout:
        serviceProvider.post_logout_redirect_uris.join("\n"),
      Alg_ID_token: serviceProvider.id_token_signed_response_alg || "",
      Alg_userinfo: serviceProvider.userinfo_signed_response_alg || "",
      Scopes: serviceProvider.scopes.join(", "),
    };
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
