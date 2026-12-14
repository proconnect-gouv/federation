import { ConfigService } from "#libs/config";
import { CryptographyService } from "#libs/cryptography";
import { getConfigMock } from "#mocks/config";
import { Test, TestingModule } from "@nestjs/testing";
import { SessionCannotCommitUndefinedSession } from "../exceptions";
import { SessionBackendStorageService } from "./session-backend-storage.service";
import { SessionCookiesService } from "./session-cookies.service";
import { SessionLifecycleService } from "./session-lifecycle.service";
import { SessionLocalStorageService } from "./session-local-storage.service";

describe("SessionLifecycleService", () => {
  let service: SessionLifecycleService;

  const configMock = getConfigMock();

  const cryptographyMock = {
    genRandomString: jest.fn(),
  };

  const localStorageMock = {
    get: jest.fn(),
    setStore: jest.fn(),
    getId: jest.fn(),
    getStore: jest.fn(),
  };

  const backendStorageMock = {
    get: jest.fn(),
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

  describe("commit()", () => {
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
