import { ConfigService } from "#libs/config";
import { CryptographyService } from "#libs/cryptography";
import { LoggerService } from "#libs/logger";
import { MongooseCollectionOperationWatcherHelper } from "#libs/mongoose";
import { getLoggerMock } from "#mocks/logger";
import { EventBus } from "@nestjs/cqrs";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { plainToInstance } from "class-transformer";
import { validate, ValidationError } from "class-validator";
import { IdentityProviderAdapterMongoService } from "./identity-provider-adapter-mongo.service";

jest.mock("class-validator", () => ({
  ...jest.requireActual("class-validator"),
  validate: jest.fn(),
}));

jest.mock("class-transformer", () => ({
  ...jest.requireActual("class-transformer"),
  plainToInstance: jest.fn(),
}));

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
    jwksURL: "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/certs",
    name: "provider1",
    title: "provider 1",
    tokenURL: "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/token",
    token_endpoint_auth_method: "client_secret_post",
    uid: "uid",
    url: "https://core-fcp-high.docker.dev-franceconnect.fr",
    userInfoURL:
      "https://core-fcp-high.docker.dev-franceconnect.fr/api/v2/userinfo",
    userinfo_encrypted_response_alg: "RSA-OAEP",
    userinfo_encrypted_response_enc: "A256GCM",
    userinfo_signed_response_alg: "HS256",
  };

  const invalidIdentityProviderMock = {
    ...legacyIdentityProviderMock,
    active: "NOT_A_BOOLEAN",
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

  const validateMock = jest.mocked(validate);
  const plainToInstanceMock = jest.mocked(plainToInstance);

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
    plainToInstanceMock.mockImplementation((_dto, obj) => obj);
  });

  describe("findAllIdentityProvider", () => {
    it("should log an alert if an entry is excluded by the DTO", async () => {
      // setup
      const invalidIdentityProviderListMock = [
        legacyIdentityProviderMock,
        invalidIdentityProviderMock,
      ];
      validateMock
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([new ValidationError()]);

      repositoryMock.lean = jest
        .fn()
        .mockResolvedValueOnce(invalidIdentityProviderListMock);

      // action
      await service["findAllIdentityProvider"]();

      // expect
      expect(loggerMock.error).toHaveBeenCalledTimes(1);
      expect(loggerMock.error).toHaveBeenCalledWith({
        msg: `Identity provider "${invalidIdentityProviderMock.name}" (${invalidIdentityProviderMock.uid}) was excluded at DTO validation`,
        validationErrors: [{}],
      });
    });
  });

  describe("decryptClientSecret", () => {
    it("should get clientSecretEncryptKey and decryptClientSecretFeature from config", () => {
      // Given
      const clientSecretMock = "some string";
      const decryptClientSecretFeature = false;
      const clientSecretEncryptKey = "Key";
      configMock.get.mockReturnValueOnce({
        clientSecretEncryptKey,
        decryptClientSecretFeature,
      });

      // When
      service["decryptClientSecret"](clientSecretMock);
      // Then
      expect(configMock.get).toHaveBeenCalledTimes(1);
    });
  });
});
