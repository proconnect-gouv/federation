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
import { ServiceProviderAdapterMongoService } from "./service-provider-adapter-mongo.service";

jest.mock("class-validator", () => ({
  ...jest.requireActual("class-validator"),
  validate: jest.fn(),
}));

jest.mock("class-transformer", () => ({
  ...jest.requireActual("class-transformer"),
  plainToInstance: jest.fn(),
}));

describe("ServiceProviderAdapterMongoService", () => {
  let service: ServiceProviderAdapterMongoService;

  const validServiceProviderMock = {
    key: "987654321987654321987654321987654",
    active: true,
    name: "foo",
    title: "title",
    client_secret: "This is an encrypted string, don't ask !",
    scopes: ["openid", "profile"],
    redirect_uris: ["https://sp-site.fr/redirect_uris"],
    post_logout_redirect_uris: ["https://sp-site.fr/post_logout_redirect_uris"],
    id_token_signed_response_alg: "ES256",
    userinfo_signed_response_alg: "ES256",
    type: "public",
  };

  const invalidServiceProviderMock = {
    ...validServiceProviderMock,
    active: "NOT_A_BOOLEAN",
  };

  const serviceProviderListMock = [validServiceProviderMock];

  const loggerMock = getLoggerMock();

  const cryptographyMock = {
    decrypt: jest.fn(),
  };

  const repositoryMock = {
    find: jest.fn(),
    lean: jest.fn(),
    watch: jest.fn(),
  };

  const eventBusMock: object = {
    publish: jest.fn(),
  };

  const mongooseCollectionOperationWatcherHelperMock = {
    connectAllWatchers: jest.fn(),
    watchWith: jest.fn(),
  };

  const serviceProviderModel = getModelToken("ServiceProvider");

  const configMock = {
    get: jest.fn(),
  };

  const validateMock = jest.mocked(validate);
  const plainToInstanceMock = jest.mocked(plainToInstance);

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CryptographyService,
        ServiceProviderAdapterMongoService,
        {
          provide: serviceProviderModel,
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

    service = module.get<ServiceProviderAdapterMongoService>(
      ServiceProviderAdapterMongoService,
    );

    repositoryMock.find.mockReturnValueOnce(repositoryMock);
    repositoryMock.lean.mockResolvedValueOnce(serviceProviderListMock);
    plainToInstanceMock.mockImplementation((_dto, obj) => obj);
  });

  describe("refreshCache", () => {
    beforeEach(() => {
      // Given
      service.getList = jest.fn();
    });

    it("should call getList method with true value in param", async () => {
      // When
      await service.refreshCache();
      // Then
      expect(service.getList).toHaveBeenCalledTimes(1);
      expect(service.getList).toHaveBeenCalledWith(true);
    });
  });

  describe("findAllServiceProvider", () => {
    beforeEach(() => {
      configMock.get.mockReturnValue({
        isLocalhostAllowed: false,
      });
      validateMock.mockResolvedValueOnce([]);
    });

    it("should have called find once", async () => {
      // action
      await service["findAllServiceProvider"]();

      // expect
      expect(repositoryMock.find).toHaveBeenCalledTimes(1);
    });

    it("should have called find with a filter argument containing active true", async () => {
      // setup
      const expectedRequestFilter = {
        active: true,
      };
      // action
      await service["findAllServiceProvider"]();

      // expect
      expect(repositoryMock.find).toHaveBeenCalledWith(expectedRequestFilter);
    });

    it("should return result of type list", async () => {
      // action
      const result = await service["findAllServiceProvider"]();

      // expect
      expect(result).toStrictEqual(serviceProviderListMock);
    });

    it("should log a warning if an entry is excluded by the DTO", async () => {
      // setup
      validateMock.mockResolvedValueOnce([new ValidationError()]);

      const invalidServiceProviderListMock = [
        validServiceProviderMock,
        invalidServiceProviderMock,
      ];

      repositoryMock.lean = jest
        .fn()
        .mockResolvedValueOnce(invalidServiceProviderListMock);

      // action
      await service["findAllServiceProvider"]();

      // expect
      expect(loggerMock.error).toHaveBeenCalledTimes(1);
    });

    it("should filter out any entry excluded by the DTO", async () => {
      // setup
      validateMock.mockResolvedValueOnce([new ValidationError()]);

      const invalidServiceProviderListMock = [
        validServiceProviderMock,
        invalidServiceProviderMock,
      ];

      repositoryMock.lean = jest
        .fn()
        .mockResolvedValueOnce(invalidServiceProviderListMock);

      // action
      const result = await service["findAllServiceProvider"]();

      // expect
      expect(result).toEqual(serviceProviderListMock);
    });
  });

  describe("getById", () => {
    // Given
    const spListMock = [
      {
        client_id: "wizz",
      },
      {
        client_id: "foo",
      },
      {
        client_id: "bar",
      },
    ];

    it("should return an existing SP", async () => {
      // Given
      const idMock = "foo";
      service.getList = jest.fn().mockResolvedValueOnce(spListMock);
      // When
      const result = await service.getById(idMock);
      // Then
      expect(result).toEqual({
        client_id: "foo",
      });
    });
    it("should return undefined for non existing SP", async () => {
      // Given
      const idMock = "nope";
      service.getList = jest.fn().mockResolvedValueOnce(spListMock);
      // When
      const result = await service.getById(idMock);
      // Then
      expect(result).toBeUndefined();
    });
    it("should pass refresh flag to getList method", async () => {
      // Given
      const idMock = "foo";
      const refresh = true;
      service.getList = jest.fn().mockResolvedValueOnce(spListMock);
      // When
      await service.getById(idMock, refresh);
      // Then
      expect(service.getList).toHaveBeenCalledTimes(1);
      expect(service.getList).toHaveBeenCalledWith(refresh);
    });
  });
});
