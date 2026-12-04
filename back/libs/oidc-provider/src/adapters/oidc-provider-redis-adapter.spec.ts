import { RedisService } from "#libs/redis";
import { getRedisServiceMock } from "#mocks/redis";
import {
  OidcProviderParseRedisResponseException,
  OidcProviderStringifyPayloadForRedisException,
} from "../exceptions";
import {
  OIDC_PROVIDER_REDIS_PREFIX,
  OidcProviderRedisAdapter,
} from "./oidc-provider-redis.adapter";

describe("OidcProviderRedisAdapter", () => {
  let adapter;

  const redisMock = getRedisServiceMock();

  const multiMock = {
    hmset: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    expire: jest.fn(),
    rpush: jest.fn(),
    exec: jest.fn(),
    del: jest.fn(),
    ttl: jest.fn(),
  };
  const testAdapterName = "testAdapterName";
  const ServiceProviderAdapterMock = {
    getList: jest.fn(),
    getById: jest.fn(),
  };

  beforeEach(() => {
    adapter = new OidcProviderRedisAdapter(
      redisMock as unknown as RedisService,
      ServiceProviderAdapterMock,
      testAdapterName,
    );

    jest.resetAllMocks();
    redisMock.client.multi.mockReturnValue(multiMock);
    redisMock.client.ttl.mockResolvedValue(42);
    redisMock.client.lrange.mockResolvedValue(["a", "b", "c"]);
    multiMock.exec.mockImplementation();
    multiMock.hmset = jest.fn().mockReturnThis();
    multiMock.get = jest.fn().mockReturnThis();
    multiMock.set = jest.fn().mockReturnThis();
    multiMock.expire = jest.fn().mockReturnThis();
    multiMock.rpush = jest.fn().mockReturnThis();
    multiMock.exec = jest.fn().mockReturnThis();
    multiMock.del = jest.fn().mockReturnThis();
    multiMock.ttl = jest.fn().mockReturnThis();
  });

  describe("upsert", () => {
    // Given
    const idMock = "foo";
    const defaultPayload = {};

    it("should throw if expires is not a number", async () => {
      // Given
      const expires = "not a number";
      // Then
      await expect(
        adapter.upsert(idMock, defaultPayload, expires),
      ).rejects.toThrow(TypeError);
    });
    it("should not call expires if expiresIn is not provided", async () => {
      // When
      await adapter.upsert(idMock, defaultPayload);
      // Then
      expect(multiMock.expire).toHaveBeenCalledTimes(0);
    });
  });

  describe("saveGrantId", () => {
    it("should call rpush and not expire for grantId", async () => {
      // Given
      const grantId = "grantId";
      const keyMock = "foo";
      const expiresIn = 0;
      adapter["grantKeyFor"] = jest.fn();
      adapter["grantKeyFor"].mockReturnValue(
        `${OIDC_PROVIDER_REDIS_PREFIX}:grant:grantId`,
      );
      // When
      await adapter["saveGrantId"](multiMock, grantId, keyMock, expiresIn);
      // Then
      expect(multiMock.rpush).toHaveBeenCalledTimes(1);
      expect(multiMock.rpush).toHaveBeenCalledWith(
        `${OIDC_PROVIDER_REDIS_PREFIX}:grant:grantId`,
        "foo",
      );
      expect(multiMock.expire).toHaveBeenCalledTimes(0);
      expect(adapter["grantKeyFor"]).toHaveBeenCalledTimes(1);
      expect(adapter["grantKeyFor"]).toHaveBeenCalledWith("grantId");
    });
  });

  describe("saveKey", () => {
    it("should throw if JSON.stringiy fails", () => {
      // Given
      const payload = { foo: "bar", circularRef: null };
      const keyMock = "foo";
      payload.circularRef = payload;
      // Then
      expect(() => adapter["saveKey"](multiMock, keyMock, payload)).toThrow(
        OidcProviderStringifyPayloadForRedisException,
      );
    });
  });

  describe("parsedPayload", () => {
    it("should throw if raw response can not be JSON parsed", () => {
      // Given
      const payloadMock = "not so much json";
      // Then
      expect(() => adapter["parsedPayload"](payloadMock)).toThrow(
        OidcProviderParseRedisResponseException,
      );
    });
  });

  describe("findByUserCode", () => {
    it("should call find with the result of redis.get", async () => {
      // Given
      const idMock = "foo";
      adapter.find = jest.fn();
      const redisGetResolvedValue = Symbol("redisGetResolvedValue");
      redisMock.client.get.mockResolvedValueOnce(redisGetResolvedValue);
      // When
      await adapter.findByUserCode(idMock);
      // Then
      expect(redisMock.client.get).toHaveBeenCalledTimes(1);
      expect(redisMock.client.get).toHaveBeenCalledWith(
        `${OIDC_PROVIDER_REDIS_PREFIX}:userCode:foo`,
      );
      expect(adapter.find).toHaveBeenCalledTimes(1);
      expect(adapter.find).toHaveBeenCalledWith(redisGetResolvedValue);
    });
  });

  describe("revokeByGrantId", () => {
    it("should call redis multi", async () => {
      // Given
      const idMock = "foo";
      // When
      await adapter.revokeByGrantId(idMock);
      // Then
      expect(redisMock.client.multi).toHaveBeenCalledTimes(1);
    });
  });

  describe("fetchTtlAndValue", () => {
    const ttlMock = 42;
    const valueMock = "someValue";

    const successMock = [
      [undefined, ttlMock],
      [undefined, valueMock],
    ];

    beforeEach(() => {
      multiMock.exec.mockResolvedValue(successMock);
    });
    it("should call redis.multi", async () => {
      // Given
      const idMock = "foo";
      // When
      await adapter.fetchTtlAndValue(idMock);
      // Then
      expect(redisMock.client.multi).toHaveBeenCalledTimes(1);
    });

    it("should return ttl = -1 and value = null", async () => {
      // Given
      const idMock = "foo";
      multiMock.exec.mockResolvedValueOnce([
        [undefined, undefined],
        [undefined, null],
      ]);
      // When
      const result = await adapter.fetchTtlAndValue(idMock);
      // Then
      expect(result).toEqual({ ttl: -1, value: null });
    });
  });

  describe("getExpireAndPayload", () => {
    // Given
    const idMock = "foo";
    const ttlMock = 42;
    const valueMock = '{"some": "json", "payload": "here"}';
    const payloadMock = { some: "json", payload: "here" };
    const nowMock = 100000;
    const keyMock = "keyMockValue";

    beforeEach(() => {
      adapter.fetchTtlAndValue = jest.fn().mockResolvedValue({
        ttl: ttlMock,
        value: valueMock,
      });
      adapter.key = jest.fn().mockReturnValue(keyMock);
      adapter.parsedPayload = jest.fn().mockReturnValue(payloadMock);
      jest.spyOn(Date, "now").mockReturnValue(nowMock);
    });

    it("should call key", async () => {
      // When
      await adapter.getExpireAndPayload(idMock);
      // Then
      expect(adapter.key).toHaveBeenCalledTimes(1);
      expect(adapter.key).toHaveBeenCalledWith(idMock);
    });

    it("should return expire = -1 and payload = null", async () => {
      // Given
      adapter.fetchTtlAndValue.mockResolvedValueOnce({
        ttl: -1,
        value: null,
      });
      // When
      const result = await adapter.getExpireAndPayload(idMock);
      // Then
      expect(result).toEqual({ expire: -1, payload: null });
    });
  });
});
