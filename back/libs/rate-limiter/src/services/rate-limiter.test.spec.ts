import { ConfigService } from "#libs/config";
import { RedisService } from "#libs/redis";
import { getConfigMock } from "#mocks/config";
import { Test, TestingModule } from "@nestjs/testing";
import type Redis from "ioredis";
import MockRedis from "ioredis-mock";
import { RateLimiterKeyPrefix } from "../enum";
import { RateLimiterService } from "./rate-limiter.service";

describe("RateLimiterService", () => {
  let redis: Redis;
  let service: RateLimiterService;

  const configMock = getConfigMock();

  beforeEach(async () => {
    redis = new MockRedis();

    const module: TestingModule = await Test.createTestingModule({
      providers: [ConfigService, RedisService, RateLimiterService],
    })
      .overrideProvider(ConfigService)
      .useValue(configMock)
      .overrideProvider(RedisService)
      .useValue({ client: redis })
      .compile();

    service = module.get<RateLimiterService>(RateLimiterService);

    configMock.get.mockReturnValue({
      rateLimiterParams: [
        {
          duration: 60,
          keyPrefix: RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
          points: 1,
        },
      ],
    });
    service.onModuleInit();
  });

  afterEach(async () => {
    await redis.flushall();
    redis.disconnect();
  });

  describe("consume", () => {
    it("should let a key consume up to the configured points", async () => {
      // When
      const result = await service.consume(
        RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        "user-key",
      );

      // Then
      expect(result).toMatchObject({ consumedPoints: 1, remainingPoints: 0 });
    });

    it("should refuse a key over the configured points", async () => {
      // Given
      await service.consume(
        RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        "user-key",
      );

      // When
      const result = service.consume(
        RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        "user-key",
      );

      // Then
      await expect(result).rejects.toMatchObject({
        consumedPoints: 2,
        remainingPoints: 0,
      });
    });

    it("should count each key on its own", async () => {
      // Given
      await service.consume(
        RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        "user-key",
      );

      // When
      const result = await service.consume(
        RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        "other-user-key",
      );

      // Then
      expect(result).toMatchObject({ consumedPoints: 1, remainingPoints: 0 });
    });

    it("should throw if rate limiter is not registered", () => {
      // Then
      expect(() =>
        service.consume("UNKNOWN_PREFIX" as RateLimiterKeyPrefix, "user-key"),
      ).toThrow("Rate limiter not found for key prefix: UNKNOWN_PREFIX");
    });
  });

  describe("reward", () => {
    it("should give one point back to the key", async () => {
      // Given
      await service.consume(
        RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        "user-key",
      );

      // When
      await service.reward(RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN, "user-key");

      // Then
      const result = await service.consume(
        RateLimiterKeyPrefix.VERIFY_EMAIL_TOKEN,
        "user-key",
      );
      expect(result).toMatchObject({ consumedPoints: 1, remainingPoints: 0 });
    });
  });
});
