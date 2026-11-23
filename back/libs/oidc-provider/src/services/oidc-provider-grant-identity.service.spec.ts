import { ConfigService } from "#libs/config";
import { CryptographyService } from "#libs/cryptography";
import { LoggerService } from "#libs/logger";
import { RedisService } from "#libs/redis";
import { getLoggerMock } from "#mocks/logger";
import { getRedisServiceMock } from "#mocks/redis";
import { Test, TestingModule } from "@nestjs/testing";
import { GrantIdentity } from "../dto";
import { OidcCtx } from "../interfaces";
import { OidcProviderGrantIdentityService } from "./oidc-provider-grant-identity.service";

describe("OidcProviderGrantIdentityService", () => {
  let service: OidcProviderGrantIdentityService;

  const configServiceMock = { get: jest.fn() };
  const redisMock = getRedisServiceMock();
  const loggerMock = getLoggerMock();
  // reversible stand-in for the symmetric encryption
  const cryptographyMock = {
    encryptSymetric: jest.fn((key: string, data: string) => `${key}(${data})`),
    decryptSymetric: jest.fn((key: string, data: string) =>
      data.slice(key.length + 1, -1),
    ),
  };

  const grantIdentity = {
    spIdentity: { sub: "test-sub", email: "jean@example.gouv.fr" },
    sessionId: "session-id",
  } as GrantIdentity;
  const storedCipher = `key(${JSON.stringify(grantIdentity)})`;

  const ctxWithGrant = (jti?: string) =>
    ({
      oidc: { entities: jti ? { Grant: { jti } } : {} },
    }) as unknown as OidcCtx;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OidcProviderGrantIdentityService,
        { provide: ConfigService, useValue: configServiceMock },
        { provide: RedisService, useValue: redisMock },
        { provide: CryptographyService, useValue: cryptographyMock },
        { provide: LoggerService, useValue: loggerMock },
      ],
    }).compile();

    service = module.get(OidcProviderGrantIdentityService);
    jest.clearAllMocks();
    redisMock.client.get.mockReset();

    configServiceMock.get.mockReturnValue({ encryptionKey: "key" });
  });

  describe("save", () => {
    it("should store the encrypted identity under the grant, for the given TTL", async () => {
      // When
      await service.save("grant-id", grantIdentity, 600);

      // Then
      expect(redisMock.client.set).toHaveBeenCalledWith(
        "OIDC-P:grant-identity:grant-id",
        storedCipher,
        "EX",
        600,
      );
    });
  });

  describe("findFromToken", () => {
    it("should return the identity stored for the grant of the token", async () => {
      // Given
      redisMock.client.get.mockResolvedValueOnce(storedCipher);

      // When
      const result = await service.findFromToken({ grantId: "grant-id" });

      // Then
      expect(redisMock.client.get).toHaveBeenCalledWith(
        "OIDC-P:grant-identity:grant-id",
      );
      expect(result).toEqual(grantIdentity);
    });

    it("should return undefined when the grant has no identity", async () => {
      // Given
      redisMock.client.get.mockResolvedValueOnce(null);

      // When
      const result = await service.findFromToken({ grantId: "grant-id" });

      // Then
      expect(result).toBeUndefined();
    });

    it("should return undefined and log when the stored identity is invalid", async () => {
      // Given
      redisMock.client.get.mockResolvedValueOnce(
        `key(${JSON.stringify({ spIdentity: grantIdentity.spIdentity })})`,
      );

      // When
      const result = await service.findFromToken({ grantId: "grant-id" });

      // Then
      expect(result).toBeUndefined();
      expect(loggerMock.error).toHaveBeenCalled();
    });

    it("should return undefined without reading Redis when the token has no grant", async () => {
      // When
      const results = [
        await service.findFromToken(undefined),
        await service.findFromToken({}),
      ];

      // Then
      expect(results).toEqual([undefined, undefined]);
      expect(redisMock.client.get).not.toHaveBeenCalled();
    });
  });

  describe("findFromLoadedGrant", () => {
    it("should return the identity stored for the grant loaded by oidc-provider", async () => {
      // Given
      redisMock.client.get.mockResolvedValueOnce(storedCipher);

      // When
      const result = await service.findFromLoadedGrant(
        ctxWithGrant("grant-id"),
      );

      // Then
      expect(redisMock.client.get).toHaveBeenCalledWith(
        "OIDC-P:grant-identity:grant-id",
      );
      expect(result).toEqual(grantIdentity);
    });

    it("should return undefined when the grant has no identity", async () => {
      // Given
      redisMock.client.get.mockResolvedValueOnce(null);

      // When
      const result = await service.findFromLoadedGrant(
        ctxWithGrant("grant-id"),
      );

      // Then
      expect(result).toBeUndefined();
    });

    it("should return undefined without reading Redis when oidc-provider loaded no grant", async () => {
      // When
      const results = [
        await service.findFromLoadedGrant(ctxWithGrant()),
        await service.findFromLoadedGrant({} as OidcCtx),
      ];

      // Then
      expect(results).toEqual([undefined, undefined]);
      expect(redisMock.client.get).not.toHaveBeenCalled();
    });
  });
});
