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
  };

  const lifecycleMock = {
    clear: jest.fn(),
    initCache: jest.fn(),
    init: jest.fn(),
    destroy: jest.fn(),
    commit: jest.fn(),
    duplicate: jest.fn(),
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

  describe("getDataFromBackend()", () => {
    it("should return the session read by backendStorage.get()", async () => {
      // When
      const result = await service.getDataFromBackend(sessionId);

      // Then
      expect(backendStorageMock.get).toHaveBeenCalledWith(sessionId);
      expect(result).toBe("mockedReturnValue::get");
    });
  });
});
