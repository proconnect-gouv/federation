import { ConfigService } from "#libs/config";
import { CryptographyService } from "#libs/cryptography";
import { LoggerService } from "#libs/logger";
import { RedisService } from "#libs/redis";
import { getConfigMock } from "#mocks/config";
import { getLoggerMock } from "#mocks/logger";
import { getRedisServiceMock, getRedisServiceMultiMock } from "#mocks/redis";
import { Test, TestingModule } from "@nestjs/testing";
import { plainToInstance } from "class-transformer";
import { validate, ValidationError } from "class-validator";
import {
  SessionAliasNotFoundException,
  SessionBadAliasException,
  SessionBadFormatException,
  SessionBadStringifyException,
  SessionNotFoundException,
  SessionStorageException,
} from "../exceptions";
import { SessionBackendStorageService } from "./session-backend-storage.service";

jest.mock("#libs/common");

jest.mock("class-validator", () => ({
  ...jest.requireActual("class-validator"),
  validate: jest.fn(),
}));

jest.mock("class-transformer", () => ({
  ...jest.requireActual("class-transformer"),
  plainToInstance: jest.fn(),
}));

describe("SessionBackendStorageService", () => {
  let service: SessionBackendStorageService;

  const configMock = getConfigMock();
  const loggerMock = getLoggerMock();

  const encryptionKeyMock = "encryptionKeyMock";
  const configDataMock = {
    schema: {},
    lifetime: 42,
    encryptionKey: encryptionKeyMock,
    prefix: "prefixMock",
  };

  const redisMock = getRedisServiceMock();
  const redisMultiMock = getRedisServiceMultiMock();

  const redisDataMock = {
    data: Symbol(),
  };

  const cryptographyMock = {
    encryptSymetric: jest.fn(),
    decryptSymetric: jest.fn(),
  };

  const sessionId = "sessionId";

  const validateMock = jest.mocked(validate);
  const plainToInstanceMock = jest.mocked(plainToInstance);

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionBackendStorageService,
        ConfigService,
        CryptographyService,
        RedisService,
        LoggerService,
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configMock)
      .overrideProvider(CryptographyService)
      .useValue(cryptographyMock)
      .overrideProvider(RedisService)
      .useValue(redisMock)
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .compile();

    service = module.get<SessionBackendStorageService>(
      SessionBackendStorageService,
    );

    configMock.get.mockReturnValue(configDataMock);

    redisMock.client.get.mockResolvedValue(redisDataMock);
    redisMock.client.multi.mockReturnValue(redisMultiMock);

    plainToInstanceMock.mockImplementation((_dto, obj) => obj);
  });

  describe("get()", () => {
    const sessionKey = "sessionKey";
    const deserializedData = {};

    beforeEach(() => {
      service["getSessionKey"] = jest.fn().mockReturnValue(sessionKey);
      service["deserialize"] = jest.fn().mockReturnValue(deserializedData);
      service["validate"] = jest.fn();
    });

    it("should throw if data is empty", async () => {
      // Given
      const dataMock = undefined;
      redisMock.client.get.mockResolvedValue(dataMock);

      // When / Then
      await expect(service.get(sessionId)).rejects.toThrow(
        SessionNotFoundException,
      );
    });

    it("should throw SessionStorageException if redis.client throws", async () => {
      // Given
      const error = new Error("error");
      redisMock.client.get.mockRejectedValueOnce(error);

      // When / Then
      await expect(service.get(sessionId)).rejects.toThrow(
        SessionStorageException,
      );
    });

    it("should log if data is invalid", async () => {
      validateMock.mockResolvedValueOnce([new ValidationError()]);

      // When
      await service.get(sessionId);

      // Then
      expect(loggerMock.error).toHaveBeenCalledTimes(1);
    });
  });

  describe("remove()", () => {
    const key = "key";

    beforeEach(() => {
      service["getSessionKey"] = jest.fn().mockReturnValue(key);
    });

    it("should return the result of redis.client.del()", async () => {
      // Given
      const result = 1;
      redisMock.client.del.mockResolvedValue(result);

      // When
      const response = await service.remove(sessionId);

      // Then
      expect(response).toBe(result);
    });
  });

  describe("expire()", () => {
    const key = "key";
    const ttl = 100;

    beforeEach(() => {
      service["getSessionKey"] = jest.fn().mockReturnValue(key);
    });

    it("should return the result of redis.client.expire()", async () => {
      // Given
      const result = 1;
      redisMock.client.expire.mockResolvedValue(result);

      // When
      const response = await service.expire(sessionId, ttl);

      // Then
      expect(response).toBe(result);
    });
  });

  describe("serialize()", () => {
    const data = { foo: "bar" };

    const jsonStringifyResult = "jsonStringifyResult";

    beforeEach(() => {
      jest.spyOn(JSON, "stringify").mockReturnValue(jsonStringifyResult);
    });

    it("should throw SessionBadStringifyException if JSON.stringify() throws", () => {
      // Given
      const error = new Error("error");
      jest.mocked(JSON.stringify).mockImplementationOnce(() => {
        throw error;
      });

      // When / Then
      expect(() => service["serialize"](data)).toThrow(
        SessionBadStringifyException,
      );
    });
  });

  describe("deserialize()", () => {
    const dataCipher = "dataCipher";
    const data = { foo: "bar" };

    beforeEach(() => {
      cryptographyMock.decryptSymetric.mockReturnValue(JSON.stringify(data));
      jest.spyOn(JSON, "parse").mockReturnValue(data);
    });

    it("should throw SessionBadFormatException if JSON.parse() throws", () => {
      // Given
      const error = new Error("error");
      jest.mocked(JSON.parse).mockImplementationOnce(() => {
        throw error;
      });

      // When / Then
      expect(() => service["deserialize"](dataCipher)).toThrow(
        SessionBadFormatException,
      );
    });
  });

  describe("getAlias", () => {
    const alias = "alias";

    it("should throw SessionBadAliasException if alias is empty", async () => {
      // When / Then
      await expect(service.getAlias("")).rejects.toThrow(
        SessionBadAliasException,
      );
    });

    it("should return the result of client.get()", async () => {
      // Given
      const redisResult = "redisResult";
      redisMock.client.get.mockResolvedValue(redisResult);

      // When
      const result = await service.getAlias(alias);

      // Then
      expect(result).toBe(redisResult);
    });

    it("should return the result of client.get()", async () => {
      // Given
      const redisResult = undefined;
      redisMock.client.get.mockResolvedValue(redisResult);

      // When / Then
      await expect(service.getAlias(alias)).rejects.toThrow(
        SessionAliasNotFoundException,
      );
    });
  });
});
