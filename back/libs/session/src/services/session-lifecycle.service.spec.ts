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
    // Given
    let storeMock: { data: symbol; id: symbol; sync: boolean };

    beforeEach(() => {
      storeMock = {
        data: Symbol("dataMock"),
        id: Symbol("idMock"),
        sync: false,
      };
      localStorageMock.getStore.mockReturnValue(storeMock);
      backendStorageMock.save.mockResolvedValue(true);
    });

    it("should throw if session id is falsy", async () => {
      // Given
      localStorageMock.getStore.mockReturnValueOnce({ id: undefined });

      // When  / Then
      await expect(service.commit()).rejects.toThrow(
        SessionCannotCommitUndefinedSession,
      );
    });

    it("should mark the store synced and return true when the save succeeds", async () => {
      // When
      const result = await service.commit();

      // Then
      expect({ result, sync: storeMock.sync }).toEqual({
        result: true,
        sync: true,
      });
    });

    it("should keep the store unsynced when the session changes while the save is pending", async () => {
      // Given
      let currentStore = storeMock;
      localStorageMock.getStore.mockImplementation(() => currentStore);
      localStorageMock.setStore.mockImplementation((store) => {
        currentStore = store;
      });
      let finishSave: (saved: boolean) => void;
      backendStorageMock.save.mockReturnValue(
        new Promise((resolve) => {
          finishSave = resolve;
        }),
      );

      // When
      const committing = service.commit();
      currentStore.sync = false;
      finishSave(true);
      await committing;

      // Then
      expect(currentStore.sync).toBe(false);
    });

    it("should leave the store unsynced and rethrow when the save throws", async () => {
      // Given
      const error = new Error("EXECABORT");
      backendStorageMock.save.mockRejectedValue(error);

      // When
      const committing = service.commit();

      // Then
      await expect(committing).rejects.toBe(error);
      expect(storeMock.sync).toBe(false);
    });

    it("should leave the store unsynced and return false when the save fails", async () => {
      // Given
      backendStorageMock.save.mockResolvedValue(false);

      // When
      const result = await service.commit();

      // Then
      expect({ result, sync: storeMock.sync }).toEqual({
        result: false,
        sync: false,
      });
    });
  });
});
