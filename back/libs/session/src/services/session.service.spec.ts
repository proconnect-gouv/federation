import { Test, TestingModule } from "@nestjs/testing";
import { Request, Response } from "express";
import { SessionBackendStorageService } from "./session-backend-storage.service";
import { SessionCookiesService } from "./session-cookies.service";
import { SessionLifecycleService } from "./session-lifecycle.service";
import { SessionLocalStorageService } from "./session-local-storage.service";
import { SessionService } from "./session.service";

describe("SessionService", () => {
  let service: SessionService;

  const localStorageMock = {
    get: jest.fn(),
    set: jest.fn(),
    getId: jest.fn(),
  };

  const backendStorageMock = {
    get: jest.fn(),
    expire: jest.fn(),
    setAlias: jest.fn(),
    getAlias: jest.fn(),
  };

  const lifecycleMock = {
    clear: jest.fn(),
    initCache: jest.fn(),
    init: jest.fn(),
    destroy: jest.fn(),
    commit: jest.fn(),
    duplicate: jest.fn(),
    refresh: jest.fn(),
  };

  const cookiesMock = {
    get: jest.fn(),
  };

  const mocks = [
    localStorageMock,
    backendStorageMock,
    lifecycleMock,
    cookiesMock,
  ];

  const req = {} as Request;
  const res = {} as Response;
  const sessionId = "sessionId";

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionService,
        SessionLocalStorageService,
        SessionBackendStorageService,
        SessionLifecycleService,
        SessionCookiesService,
      ],
    })
      .overrideProvider(SessionLocalStorageService)
      .useValue(localStorageMock)
      .overrideProvider(SessionBackendStorageService)
      .useValue(backendStorageMock)
      .overrideProvider(SessionLifecycleService)
      .useValue(lifecycleMock)
      .overrideProvider(SessionCookiesService)
      .useValue(cookiesMock)
      .compile();

    service = module.get<SessionService>(SessionService);

    mocks.forEach((mockService) => {
      Object.entries(mockService).forEach(([methodName, methodMock]) => {
        methodMock.mockReturnValueOnce(`mockedReturnValue::${methodName}`);
      });
    });
  });

  describe("destroy()", () => {
    it("should call lifecycle.destroy()", async () => {
      // When
      await service.destroy(res);

      // Then
      expect(lifecycleMock.destroy).toHaveBeenCalledTimes(1);
      expect(lifecycleMock.destroy).toHaveBeenCalledWith(res);
    });
  });

  describe("refresh()", () => {
    it("should call lifecycle.refresh()", async () => {
      // When
      await service.refresh(req, res);

      // Then
      expect(lifecycleMock.refresh).toHaveBeenCalledTimes(1);
      expect(lifecycleMock.refresh).toHaveBeenCalledWith(req, res);
    });

    it("should return result of lifecycle.refresh()", async () => {
      // When
      const result = await service.refresh(req, res);

      // Then
      expect(result).toBe("mockedReturnValue::refresh");
    });
  });

  describe("getDataFromBackend()", () => {
    it("should call backendStorage.get()", async () => {
      // When
      await service.getDataFromBackend(sessionId);

      // Then
      expect(backendStorageMock.get).toHaveBeenCalledTimes(1);
      expect(backendStorageMock.get).toHaveBeenCalledWith(sessionId);
    });

    it("should return result of backendStorage.get()", async () => {
      // When
      const result = await service.getDataFromBackend(sessionId);

      // Then
      expect(result).toBe("mockedReturnValue::get");
    });
  });

  describe("expire()", () => {
    it("should call backendStorage.expire()", async () => {
      // Given
      const ttl = 123;

      // When
      await service.expire(sessionId, ttl);

      // Then
      expect(backendStorageMock.expire).toHaveBeenCalledTimes(1);
      expect(backendStorageMock.expire).toHaveBeenCalledWith(sessionId, ttl);
    });

    it("should return result of backendStorage.expire()", async () => {
      // Given
      const ttl = 123;

      // When
      const result = await service.expire(sessionId, ttl);

      // Then
      expect(result).toBe("mockedReturnValue::expire");
    });
  });

  describe("getAlias()", () => {
    it("should call backendStorage.getAlias()", async () => {
      // Given
      const key = "key";

      // When
      await service.getAlias(key);

      // Then
      expect(backendStorageMock.getAlias).toHaveBeenCalledTimes(1);
      expect(backendStorageMock.getAlias).toHaveBeenCalledWith(key);
    });

    it("should return result of backendStorage.getAlias()", async () => {
      // Given
      const key = "key";

      // When
      const result = await service.getAlias(key);

      // Then
      expect(result).toBe("mockedReturnValue::getAlias");
    });
  });
});
