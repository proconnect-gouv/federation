import { ConfigService } from "#libs/config";
import { CryptographyService } from "#libs/cryptography";
import { getConfigMock } from "#mocks/config";
import { Test, TestingModule } from "@nestjs/testing";
import { Request, Response } from "express";
import { SessionCannotCommitUndefinedSession } from "../exceptions";
import { SessionBackendStorageService } from "./session-backend-storage.service";
import { SessionCookiesService } from "./session-cookies.service";
import { SessionLifecycleService } from "./session-lifecycle.service";
import { SessionLocalStorageService } from "./session-local-storage.service";

jest.mock("#libs/common");

describe("SessionLifecycleService", () => {
  let service: SessionLifecycleService;

  const configMock = getConfigMock();
  const sessionIdLength = Symbol("sessionIdLength");

  const cryptographyMock = {
    genRandomString: jest.fn(),
  };

  const randomStringValue = Symbol("randomStringValue");

  const res = {
    cookie: jest.fn(),
  } as unknown as Response;

  const req = {} as Request;

  const localStorageMock = {
    get: jest.fn(),
    setStore: jest.fn(),
    getId: jest.fn(),
    getStore: jest.fn(),
  };

  const backendStorageMock = {
    get: jest.fn(),
    expire: jest.fn(),
    setAlias: jest.fn(),
    getAlias: jest.fn(),
    remove: jest.fn(),
    save: jest.fn(),
  };

  const cookiesMock = {
    set: jest.fn(),
    get: jest.fn(),
    remove: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionLifecycleService,
        ConfigService,
        CryptographyService,
        SessionLocalStorageService,
        SessionBackendStorageService,
        SessionLifecycleService,
        SessionCookiesService,
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configMock)
      .overrideProvider(CryptographyService)
      .useValue(cryptographyMock)
      .overrideProvider(SessionLocalStorageService)
      .useValue(localStorageMock)
      .overrideProvider(SessionBackendStorageService)
      .useValue(backendStorageMock)
      .overrideProvider(SessionCookiesService)
      .useValue(cookiesMock)
      .compile();

    service = module.get<SessionLifecycleService>(SessionLifecycleService);

    cryptographyMock.genRandomString.mockReturnValue(randomStringValue);
    configMock.get.mockReturnValue({ sessionIdLength });
  });

  describe("clear()", () => {
    // Given
    const sessionId = "sessionId";

    beforeEach(() => {
      localStorageMock.getStore.mockReturnValue({ id: sessionId });
      service["init"] = jest.fn().mockReturnValue(sessionId);
    });

    it("should call localStorage.getStore()", () => {
      // When
      service.clear();

      // Then
      expect(localStorageMock.getStore).toHaveBeenCalledTimes(1);
    });
  });

  describe("refresh()", () => {
    // Given
    const getResult = Symbol("getResult");
    const configDataMock = { lifetime: Symbol("lifetime") };

    beforeEach(() => {
      cookiesMock.get.mockReturnValue(getResult);
      configMock.get.mockReturnValue(configDataMock);
    });

    it("should call backendStorage.expire()", async () => {
      // When
      await service.refresh(req, res);

      // Then
      expect(backendStorageMock.expire).toHaveBeenCalledTimes(1);
      expect(backendStorageMock.expire).toHaveBeenCalledWith(
        getResult,
        configDataMock.lifetime,
      );
    });
  });

  describe("destroy()", () => {
    // Given
    const storeMock = {
      id: Symbol("idMock"),
    };

    const removeResult = Symbol("removeResult");

    beforeEach(() => {
      localStorageMock.getStore.mockReturnValue(storeMock);
      backendStorageMock.remove.mockReturnValue(removeResult);
    });

    it("should call backendStorage.remove()", async () => {
      // When
      await service.destroy(res);

      // Then
      expect(backendStorageMock.remove).toHaveBeenCalledTimes(1);
      expect(backendStorageMock.remove).toHaveBeenCalledWith(storeMock.id);
    });
  });

  describe("commit()", () => {
    // Given
    const storeMock = {
      id: Symbol("idMock"),
      data: Symbol("dataMock"),
      sync: false,
    };

    beforeEach(() => {
      localStorageMock.getStore.mockReturnValue(storeMock);
    });

    it("should throw if session id is falsy", async () => {
      // Given
      localStorageMock.getStore.mockReturnValueOnce({ id: undefined });

      // When  / Then
      await expect(service.commit()).rejects.toThrow(
        SessionCannotCommitUndefinedSession,
      );
    });
  });
});
