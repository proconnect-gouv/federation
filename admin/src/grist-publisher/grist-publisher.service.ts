import { Injectable } from "@nestjs/common";
import { ConfigService } from "nestjs-config";
import { GristConfig } from "../config/grist";
import { IdentityProviderFromDb } from "../identity-provider/identity-provider.mongodb.entity";
import { LoggerService } from "../logger/logger.service";
import { ServiceProviderFromDb } from "../service-provider/service-provider.mongodb.entity";
import { GristApiClientService } from "./grist-api-client.service";
import { toGristCsv } from "./grist-csv";
import {
  GristTarget,
  IDENTITY_PROVIDER_GRIST_COLUMNS,
  SERVICE_PROVIDER_GRIST_COLUMNS,
  toIdentityProviderGristRecord,
  toServiceProviderGristRecord,
} from "./grist-records";
import { GristS3UploaderService } from "./grist-s3-uploader.service";

/** A Grist table, as each publication names it. */
interface GristTable<providerT> {
  apiTableId: string;
  csvName: string;
  columns: readonly (keyof providerT & string)[];
}

/**
 * Publishes all the providers of the network after each edit:
 * - to the S3 bucket when enabled, as a CSV file written without any
 *   comparison, which is cheap (one small file, overwritten) and simpler: the
 *   `publish-to-grist` job of `statisticat` compares it with Grist, and writes
 *   nothing when they match;
 * - otherwise to the Grist API when GRIST_DOMAIN is set, which sends only the
 *   differences.
 */
@Injectable()
export class GristPublisherService {
  constructor(
    private readonly logger: LoggerService,
    private readonly config: ConfigService,
    private readonly apiClient: GristApiClientService,
    private readonly s3Uploader: GristS3UploaderService,
  ) {}

  async publishServiceProviders(
    serviceProviders: ServiceProviderFromDb[],
  ): Promise<{ ok: true }> {
    const target = this.getGristTarget();
    return this.publish(
      {
        apiTableId: this.getConfig().gristServiceProvidersTableId,
        csvName: "fournisseurs-de-service",
        columns: SERVICE_PROVIDER_GRIST_COLUMNS,
      },
      serviceProviders.map((serviceProvider) =>
        toServiceProviderGristRecord(serviceProvider, target),
      ),
    );
  }

  async publishIdentityProviders(
    identityProviders: IdentityProviderFromDb[],
  ): Promise<{ ok: true }> {
    const target = this.getGristTarget();
    return this.publish(
      {
        apiTableId: this.getConfig().gristIdentityProvidersTableId,
        csvName: "fournisseurs-d-identite",
        columns: IDENTITY_PROVIDER_GRIST_COLUMNS,
      },
      identityProviders.map((identityProvider) =>
        toIdentityProviderGristRecord(identityProvider, target),
      ),
    );
  }

  private async publish<
    providerT extends { UID: string; Reseau: string; Environnement: string },
  >(table: GristTable<providerT>, records: providerT[]): Promise<{ ok: true }> {
    const { gristS3PublicationEnabled, gristDomain } = this.getConfig();
    if (gristS3PublicationEnabled) {
      if (gristDomain) {
        this.logger.warn(
          "GRIST_DOMAIN is ignored: the S3 publication replaces the Grist API one",
        );
      }
      await this.s3Uploader.upload(
        this.csvFileName(table.csvName),
        toGristCsv(table.columns, records),
      );
    } else if (gristDomain) {
      await this.apiClient.publish(table.apiTableId, records);
    }
    return { ok: true };
  }

  private getConfig(): GristConfig {
    return this.config.get("grist");
  }

  private getGristTarget(): GristTarget {
    const { gristNetworkName, gristEnvironmentName } = this.getConfig();
    return {
      networkName: gristNetworkName,
      environmentName: gristEnvironmentName,
    };
  }

  /**
   * One file per table, network and environment, overwritten at each
   * publication: each file holds all the providers, so the last one is enough.
   */
  private csvFileName(table: string): string {
    const { networkName, environmentName } = this.getGristTarget();
    return `${table}_${networkName}_${environmentName}.csv`;
  }
}
