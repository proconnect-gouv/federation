import { ConfigService } from "#libs/config";
import { CryptographyService } from "#libs/cryptography";
import { LoggerService } from "#libs/logger";
import { MongooseCollectionOperationWatcherHelper } from "#libs/mongoose";
import { getLoggerMock } from "#mocks/logger";
import { EventBus } from "@nestjs/cqrs";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { IdentityProviderAdapterMongoService } from "./identity-provider-adapter-mongo.service";

describe("IdentityProviderAdapterMongoService", () => {
  let service: IdentityProviderAdapterMongoService;

  const legacyIdentityProviderMock = {
    active: true,
    authzURL:
      "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/authorize",
    clientID: "clientID",
    client_secret: "7vhnwzo1yUVOJT9GJ91gD5oid56effu1",
    discovery: false,
    endSessionURL:
      "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/session/end",
    id_token_encrypted_response_alg: "RSA-OAEP",
    id_token_encrypted_response_enc: "A256GCM",
    id_token_signed_response_alg: "HS256",
    isBlockingForUnlistedEmailDomainsEnabled: false,
    isEntraID: false,
    isMfaCompliant: true,
    isRoutingEnabled: true,
    jwksURL: "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/certs",
    name: "provider1",
    siret: "81801912700021",
    title: "provider 1",
    tokenURL: "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/token",
    token_endpoint_auth_method: "client_secret_post",
    uid: "uid",
    url: "https://core-fcp-high.docker.dev-franceconnect.fr",
    useTheHyyyperbridge: false,
    userInfoURL:
      "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/userinfo",
    userinfo_encrypted_response_alg: "RSA-OAEP",
    userinfo_encrypted_response_enc: "A256GCM",
    userinfo_signed_response_alg: "HS256",
  };

  const identityProviderListMock = [legacyIdentityProviderMock];

  const loggerMock = getLoggerMock();

  const cryptographyMock = {
    decrypt: jest.fn(),
  };

  const configMock = {
    get: jest.fn(),
  };

  const repositoryMock = {
    lean: jest.fn(),
    find: jest.fn(),
    sort: jest.fn(),
    watch: jest.fn(),
  };

  const eventBusMock = {
    publish: jest.fn(),
  };

  const mongooseCollectionOperationWatcherHelperMock = {
    connectAllWatchers: jest.fn(),
    watchWith: jest.fn(),
    watch: jest.fn(),
    operationTypeWatcher: jest.fn(),
  };

  const identityProviderModel = getModelToken("IdentityProvider");

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CryptographyService,
        IdentityProviderAdapterMongoService,
        {
          provide: identityProviderModel,
          useValue: repositoryMock,
        },
        LoggerService,
        EventBus,
        ConfigService,
        MongooseCollectionOperationWatcherHelper,
      ],
    })
      .overrideProvider(CryptographyService)
      .useValue(cryptographyMock)
      .overrideProvider(ConfigService)
      .useValue(configMock)
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .overrideProvider(EventBus)
      .useValue(eventBusMock)
      .overrideProvider(MongooseCollectionOperationWatcherHelper)
      .useValue(mongooseCollectionOperationWatcherHelperMock)
      .compile();

    service = module.get<IdentityProviderAdapterMongoService>(
      IdentityProviderAdapterMongoService,
    );

    repositoryMock.lean.mockResolvedValueOnce(identityProviderListMock);
    repositoryMock.find.mockReturnValueOnce(repositoryMock);
    repositoryMock.sort.mockReturnValueOnce(repositoryMock);
  });

  describe("findAllIdentityProvider", () => {
    it("should return result of type list", async () => {
      // action
      const result = await service["findAllIdentityProvider"]();

      // expect
      expect(result).toEqual([legacyIdentityProviderMock]);
    });
  });

  describe("decryptClientSecret", () => {
    it("should return null if decryptClientSecretFeature is false", () => {
      // Given
      const clientSecretMock = "some string";
      const decryptClientSecretFeature = false;
      const clientSecretEncryptKey = "Key";
      configMock.get.mockReturnValue({
        clientSecretEncryptKey,
        decryptClientSecretFeature,
      });
      cryptographyMock.decrypt.mockReturnValue("totoIsDecrypted");

      // When
      const result = service["decryptClientSecret"](clientSecretMock);
      // Then
      expect(result).toEqual(null);
    });
  });
});
