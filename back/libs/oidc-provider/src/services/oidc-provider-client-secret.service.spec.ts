import { LoggerService } from "#libs/logger";
import { SERVICE_PROVIDER_SERVICE_TOKEN } from "#libs/oidc";
import { getLoggerMock } from "#mocks/logger";
import { Test, TestingModule } from "@nestjs/testing";
import { OidcProviderClientSecretService } from "./oidc-provider-client-secret.service";

describe("OidcProviderClientSecretService", () => {
  let service: OidcProviderClientSecretService;

  const loggerMock = getLoggerMock();
  const serviceProviderMock = {
    getList: jest.fn(),
    getById: jest.fn(),
  };

  const inOneDay = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
  const oneDayAgo = () => new Date(Date.now() - 24 * 60 * 60 * 1000);

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OidcProviderClientSecretService,
        LoggerService,
        {
          provide: SERVICE_PROVIDER_SERVICE_TOKEN,
          useValue: serviceProviderMock,
        },
      ],
    })
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .compile();

    service = module.get<OidcProviderClientSecretService>(
      OidcProviderClientSecretService,
    );
  });

  describe("isPreviousClientSecret", () => {
    it("should accept the previous client secret before it expires", async () => {
      // Given
      serviceProviderMock.getById.mockResolvedValue({
        previous_client_secret: "previous-secret",
        previous_client_secret_expires_at: inOneDay(),
      });
      // When
      const result = await service.isPreviousClientSecret(
        "client-id",
        "previous-secret",
      );
      // Then
      expect(result).toBe(true);
      expect(serviceProviderMock.getById).toHaveBeenCalledWith("client-id");
      expect(loggerMock.info).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "oidc-provider-info:previous-client-secret-used",
          client_id: "client-id",
        }),
      );
    });

    it("should refuse the previous client secret once it expired", async () => {
      // Given
      serviceProviderMock.getById.mockResolvedValue({
        previous_client_secret: "previous-secret",
        previous_client_secret_expires_at: oneDayAgo(),
      });
      // When
      const result = await service.isPreviousClientSecret(
        "client-id",
        "previous-secret",
      );
      // Then
      expect(result).toBe(false);
      expect(loggerMock.info).not.toHaveBeenCalled();
    });

    it("should refuse a previous client secret without expiration date", async () => {
      // Given
      serviceProviderMock.getById.mockResolvedValue({
        previous_client_secret: "previous-secret",
      });
      // When
      const result = await service.isPreviousClientSecret(
        "client-id",
        "previous-secret",
      );
      // Then
      expect(result).toBe(false);
    });

    it("should refuse a secret that is not the previous one", async () => {
      // Given
      serviceProviderMock.getById.mockResolvedValue({
        previous_client_secret: "previous-secret",
        previous_client_secret_expires_at: inOneDay(),
      });
      // When
      const result = await service.isPreviousClientSecret(
        "client-id",
        "another-secret",
      );
      // Then
      expect(result).toBe(false);
    });

    it("should refuse any secret when the service provider has no previous client secret", async () => {
      // Given
      serviceProviderMock.getById.mockResolvedValue({});
      // When
      const result = await service.isPreviousClientSecret(
        "client-id",
        "previous-secret",
      );
      // Then
      expect(result).toBe(false);
    });

    it("should refuse any secret when the service provider is unknown", async () => {
      // Given
      serviceProviderMock.getById.mockResolvedValue(undefined);
      // When
      const result = await service.isPreviousClientSecret(
        "client-id",
        "previous-secret",
      );
      // Then
      expect(result).toBe(false);
    });
  });

  describe("acceptPreviousClientSecret", () => {
    const buildProvider = (currentSecretMatches: boolean) => {
      function Client() {}
      Client.prototype.compareClientSecret = jest
        .fn()
        .mockReturnValue(currentSecretMatches);
      return { Client } as any;
    };

    it("should accept the current client secret without looking for the previous one", async () => {
      // Given
      const provider = buildProvider(true);
      service.acceptPreviousClientSecret(provider);
      const client = Object.create(provider.Client.prototype);
      client.clientId = "client-id";
      // When
      const result = await client.compareClientSecret("current-secret");
      // Then
      expect(result).toBe(true);
      expect(serviceProviderMock.getById).not.toHaveBeenCalled();
    });

    it("should fall back on the previous client secret", async () => {
      // Given
      const provider = buildProvider(false);
      serviceProviderMock.getById.mockResolvedValue({
        previous_client_secret: "previous-secret",
        previous_client_secret_expires_at: inOneDay(),
      });
      service.acceptPreviousClientSecret(provider);
      const client = Object.create(provider.Client.prototype);
      client.clientId = "client-id";
      // When
      const result = await client.compareClientSecret("previous-secret");
      // Then
      expect(result).toBe(true);
      expect(serviceProviderMock.getById).toHaveBeenCalledWith("client-id");
    });
  });
});
