import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { ObjectId } from "mongodb";
import { ConfigService, InjectConfig } from "nestjs-config";
import { Repository } from "typeorm";
import { GristPublisherService } from "../grist-publisher/grist-publisher.service";
import { ICrudTrack } from "../interfaces";
import { LoggerService } from "../logger/logger.service";
import { PaginationOptions, PaginationService } from "../pagination";
import { SecretManagerService } from "../utils/secret-manager.service";
import { SecretAdapter } from "../utils/secret.adapter";
import { ServiceProviderDto } from "./dto/service-provider-input.dto";
import { ServiceProviderFromDb } from "./service-provider.mongodb.entity";

@Injectable()
export class ServiceProviderService {
  GROUPED_SCOPES = {
    identity: [
      "openid",
      "given_name",
      "usual_name",
      "email",
      "uid",
      "siren",
      "siret",
      "organizational_unit",
      "belonging_population",
      "phone",
      "chorusdt",
      "idp_id",
      "idp_acr",
      "custom",
      "roles",
      "organization_label",
    ],
    desk: [
      "groups",
      "lasuite_visio",
      "lasuite_visio:rooms:list",
      "lasuite_visio:rooms:retrieve",
      "lasuite_visio:rooms:update",
      "lasuite_visio:rooms:delete",
      "lasuite_visio:rooms:create",
    ],
  };
  constructor(
    @InjectRepository(ServiceProviderFromDb, "fc-mongo")
    private readonly serviceProviderRepository: Repository<ServiceProviderFromDb>,
    private readonly secretManager: SecretManagerService,
    private readonly secretAdapter: SecretAdapter,
    private readonly logger: LoggerService,
    private readonly paginationService: PaginationService,
    private readonly gristPublisherService: GristPublisherService,
    @InjectConfig() private readonly config: ConfigService,
  ) {}

  private track(log: ICrudTrack) {
    this.logger.businessEvent(log);
  }

  async createServiceProvider(
    serviceProviderDto: ServiceProviderDto,
    user: string,
  ) {
    const serviceProviderDBEntity = this.transformDtoIntoEntity(
      serviceProviderDto,
      user,
    );

    const saveOperation = await this.serviceProviderRepository.insert(
      serviceProviderDBEntity,
    );

    this.track({
      entity: "service-provider",
      action: "create",
      user,
      name: serviceProviderDBEntity.key,
      id: saveOperation.identifiers[0].id,
    });

    const gristPublicationResult = await this.publishServiceProvidersToGrist();

    return { gristPublicationResult };
  }

  async findById(id: string): Promise<ServiceProviderFromDb> {
    const serviceProvider =
      await this.serviceProviderRepository.findOneByOrFail({
        _id: new ObjectId(id),
      });
    serviceProvider.client_secret = this.secretManager.decrypt(
      serviceProvider.client_secret,
    );
    return serviceProvider;
  }

  async update(id: string, input: ServiceProviderDto, user: string) {
    const serviceProvider =
      await this.serviceProviderRepository.findOneByOrFail({
        _id: new ObjectId(id),
      });

    serviceProvider.name = input.name;
    serviceProvider.redirect_uris = input.redirectUri;
    serviceProvider.post_logout_redirect_uris = input.redirectUriLogout;
    serviceProvider.type = input.type;
    serviceProvider.active = input.active;
    serviceProvider.updatedAt = new Date();
    serviceProvider.updatedBy = user;
    serviceProvider.userinfo_signed_response_alg =
      input.userinfo_signed_response_alg;
    serviceProvider.id_token_signed_response_alg =
      input.id_token_signed_response_alg;
    serviceProvider.introspection_signed_response_alg =
      input.introspection_signed_response_alg;
    serviceProvider.response_types = input.response_types;
    serviceProvider.grant_types = input.grant_types;
    serviceProvider.collaborators = input.collaborators;
    serviceProvider.isXdaEnabled = input.isXdaEnabled;

    /*
     * Since we have "legacy SPs" with no scope at all, we want to describe some rules
     * to update the scopes:
     * - If the user, send scopes (input.scopes) or the SP already has scopes (serviceProvider.scopes)
     * we want at least the scope "openid".
     * - If the user doesn't send scopes but the SP already have scopes, we want at least the scope "openid".
     * - If the user doesn't send scope AND the SP doesn't have scopes, we do not want to update scopes because
     * this SP is legacy and we do not want any filter.
     * - If the user send scope AND the SP doesn't have scopes, we want least the scope "openid".
     */
    if (input.scopes || serviceProvider.scopes) {
      const uniqueScopes = new Set(["openid", ...(input.scopes || [])]);

      serviceProvider.scopes = [...uniqueScopes];
    }

    this.track({
      entity: "service-provider",
      action: "update",
      user,
      id,
      name: serviceProvider.key,
    });

    await this.serviceProviderRepository.save(serviceProvider);

    const gristPublicationResult = await this.publishServiceProvidersToGrist();

    return { gristPublicationResult };
  }

  /**
   * Due to multiple bugs in typeorm with mongodb,
   * we have a hard time retrieving multiple sp by id.
   *
   * Dirty costly solution: iterate through given ids
   */
  async deleteManyServiceProvidersById(ids: string[], user: string) {
    await Promise.all(
      ids.map((id) => this.deleteServiceProviderById(id, user)),
    );

    const gristPublicationResult = await this.publishServiceProvidersToGrist();

    return { gristPublicationResult };
  }

  async deleteServiceProviderById(id: string, user: string) {
    const serviceProvider =
      await this.serviceProviderRepository.findOneByOrFail({
        _id: new ObjectId(id),
      });

    const result = await this.serviceProviderRepository.delete({
      _id: new ObjectId(id),
    });
    const hasDeletionSucceeded = result.affected === 1;

    this.track({
      entity: "service-provider",
      action: "delete",
      user,
      id,
      name: serviceProvider.key,
    });

    const gristPublicationResult = await this.publishServiceProvidersToGrist();

    return { gristPublicationResult, hasDeletionSucceeded };
  }

  /**
   * The current secret stays valid as the previous one for a while, so that
   * the service provider can deploy the new secret without any downtime.
   * Not for service providers signing with HS256: their tokens are signed with
   * the current secret, so the previous one is revoked right away.
   */
  async generateNewSecret(
    serviceProviderID: string,
    currentUser: string,
  ): Promise<ServiceProviderFromDb> {
    const serviceProvider =
      await this.serviceProviderRepository.findOneByOrFail({
        _id: new ObjectId(serviceProviderID),
      });

    const unEncryptedSecret = this.secretAdapter.generateSecret();

    const newClientSecret = this.secretManager.encrypt(unEncryptedSecret);

    const now = new Date();

    if (this.usesSymmetricSignature(serviceProvider)) {
      serviceProvider.previous_client_secret = null;
      serviceProvider.previous_client_secret_expires_at = null;
    } else {
      serviceProvider.previous_client_secret = serviceProvider.client_secret;
      serviceProvider.previous_client_secret_expires_at = new Date(
        now.getTime() +
          this.previousClientSecretLifetimeInDays() * 24 * 60 * 60 * 1000,
      );
    }

    serviceProvider.client_secret = newClientSecret;
    serviceProvider.updatedAt = now;
    serviceProvider.secretUpdatedAt = now;
    serviceProvider.secretUpdatedBy = currentUser;

    return this.serviceProviderRepository.save(serviceProvider);
  }

  async revokePreviousSecret(
    serviceProviderID: string,
    currentUser: string,
  ): Promise<ServiceProviderFromDb> {
    const serviceProvider =
      await this.serviceProviderRepository.findOneByOrFail({
        _id: new ObjectId(serviceProviderID),
      });

    serviceProvider.previous_client_secret = null;
    serviceProvider.previous_client_secret_expires_at = null;
    serviceProvider.updatedAt = new Date();
    serviceProvider.updatedBy = currentUser;

    return this.serviceProviderRepository.save(serviceProvider);
  }

  previousClientSecretLifetimeInDays(): number {
    return this.config.get("app").previousClientSecretLifetimeInDays;
  }

  hasValidPreviousSecret(serviceProvider: ServiceProviderFromDb): boolean {
    const expiresAt = serviceProvider.previous_client_secret_expires_at;
    return (
      !!serviceProvider.previous_client_secret &&
      !!expiresAt &&
      new Date(expiresAt) > new Date()
    );
  }

  usesSymmetricSignature(serviceProvider: ServiceProviderFromDb): boolean {
    return [
      serviceProvider.id_token_signed_response_alg,
      serviceProvider.userinfo_signed_response_alg,
      serviceProvider.introspection_signed_response_alg,
    ].includes("HS256");
  }

  async paginate(options: PaginationOptions) {
    const paginationParams =
      this.paginationService.buildPaginationParams(options);

    const [items, total] =
      await this.serviceProviderRepository.findAndCount(paginationParams);

    return { items, total };
  }

  getScopesGroupedByFd() {
    return this.GROUPED_SCOPES;
  }

  private transformDtoIntoEntity(
    serviceProviderDto: ServiceProviderDto,
    user: string,
  ): Omit<ServiceProviderFromDb, "_id"> {
    const now = new Date();
    const key = this.secretAdapter.generateKey();

    return {
      name: serviceProviderDto.name,
      redirect_uris: serviceProviderDto.redirectUri,
      post_logout_redirect_uris: serviceProviderDto.redirectUriLogout,
      type: serviceProviderDto.type,
      scopes: serviceProviderDto.scopes,
      userinfo_signed_response_alg:
        serviceProviderDto.userinfo_signed_response_alg,
      id_token_signed_response_alg:
        serviceProviderDto.id_token_signed_response_alg,
      introspection_signed_response_alg:
        serviceProviderDto.introspection_signed_response_alg,
      response_types: serviceProviderDto.response_types,
      grant_types: serviceProviderDto.grant_types,
      active: serviceProviderDto.active,
      client_secret: this.secretManager.encrypt(
        this.secretAdapter.generateSecret(),
      ),
      secretCreatedAt: now,
      createdAt: now,
      updatedAt: now,
      secretUpdatedAt: now,
      updatedBy: user,
      secretUpdatedBy: user,
      key,
      collaborators: serviceProviderDto.collaborators,
      isXdaEnabled: serviceProviderDto.isXdaEnabled,
    };
  }

  private async publishServiceProvidersToGrist(): Promise<
    { ok: true } | { ok: false; error: string }
  > {
    try {
      const allServiceProviders = await this.serviceProviderRepository.find();
      return await this.gristPublisherService.publishServiceProviders(
        allServiceProviders,
      );
    } catch (error: any) {
      this.logger.error(error);
      return { ok: false, error: error.message };
    }
  }
}
