import { ConfigService } from "#libs/config";
import { CryptographyService } from "#libs/cryptography";
import { RedisService } from "#libs/redis";
import { getLoggerMock } from "#mocks/logger";
import { CoreFcaSession } from "#src/dto/core-fca-session.dto";
import MockRedis from "ioredis-mock";
import {
  SessionAliasNotFoundException,
  SessionBadAliasException,
  SessionBadFormatException,
  SessionBadStringifyException,
  SessionNotFoundException,
  SessionStorageException,
} from "../exceptions";
import { SessionBackendStorageService } from "./session-backend-storage.service";

describe("SessionBackendStorageService", () => {
  const encryptionKey = "0123456789abcdef0123456789abcdef";
  const sessionId = "0ff1ce";
  const sessionKey = "test-sess::0ff1ce";

  const config = {
    get: (path: string) =>
      ({
        Session: {
          encryptionKey,
          lifetime: 42,
          prefix: "test-sess",
          schema: CoreFcaSession,
        },
      })[path],
  } as unknown as ConfigService;
  const cryptography = new CryptographyService(config);
  const logger = getLoggerMock();
  const redis = new MockRedis();
  const service = new SessionBackendStorageService(
    config,
    { client: redis } as unknown as RedisService,
    cryptography,
    logger,
  );

  beforeEach(async () => {
    jest.resetAllMocks();
    await redis.flushall();
  });

  afterAll(() => {
    redis.disconnect();
  });

  describe("get()", () => {
    it("should log the validation errors of an invalid stored session and still return it", async () => {
      // Given
      await service.save(sessionId, { User: { spId: 42 } });

      // When
      const session = await service.get(sessionId);

      // Then
      expect(session).toEqual({ User: { spId: 42 } });
      expect(logger.error.mock.calls).toEqual([
        [
          {
            msg: "SessionBackendStorageService:validate() Invalid session data from Redis.",
            validationErrors: [
              expect.objectContaining({
                children: [
                  expect.objectContaining({
                    constraints: { isString: "spId must be a string" },
                    property: "spId",
                  }),
                ],
                property: "User",
              }),
            ],
          },
        ],
      ]);
    });

    it("should throw SessionNotFoundException when nothing is stored under the id", async () => {
      // When / Then
      await expect(service.get(sessionId)).rejects.toThrow(
        SessionNotFoundException,
      );
    });

    it("should throw SessionStorageException when Redis fails", async () => {
      // Given
      const unreachableRedis = {
        client: { get: () => Promise.reject(new Error("ECONNREFUSED")) },
      } as unknown as RedisService;
      const serviceWithoutRedis = new SessionBackendStorageService(
        config,
        unreachableRedis,
        cryptography,
        logger,
      );

      // When / Then
      await expect(serviceWithoutRedis.get(sessionId)).rejects.toThrow(
        SessionStorageException,
      );
    });

    it("should throw SessionBadFormatException when the stored value decrypts to something other than JSON", async () => {
      // Given
      await redis.set(
        sessionKey,
        cryptography.encryptSymetric(encryptionKey, "not json"),
      );

      // When / Then
      await expect(service.get(sessionId)).rejects.toThrow(
        SessionBadFormatException,
      );
    });
  });

  describe("save()", () => {
    it("should throw SessionBadStringifyException when the data cannot be serialised to JSON", async () => {
      // When / Then
      await expect(service.save(sessionId, { count: 1n })).rejects.toThrow(
        SessionBadStringifyException,
      );
    });
  });

  describe("getAlias()", () => {
    it("should return the session id stored under the alias", async () => {
      // Given
      await redis.set("sub-42", sessionId);

      // When
      const result = await service.getAlias("sub-42");

      // Then
      expect(result).toBe(sessionId);
    });

    it("should throw SessionBadAliasException when the alias is empty", async () => {
      // When / Then
      await expect(service.getAlias("")).rejects.toThrow(
        SessionBadAliasException,
      );
    });

    it("should throw SessionAliasNotFoundException when nothing is stored under the alias", async () => {
      // When / Then
      await expect(service.getAlias("sub-404")).rejects.toThrow(
        SessionAliasNotFoundException,
      );
    });
  });
});
