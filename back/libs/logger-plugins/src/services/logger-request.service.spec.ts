import { AsyncLocalStorageService } from "#libs/async-local-storage";
import { ModuleRef } from "@nestjs/core";
import { Test, TestingModule } from "@nestjs/testing";
import { LoggerRequestService } from "./logger-request.service";

describe("LoggerRequestService", () => {
  let service: LoggerRequestService;

  const moduleRefMock = {
    get: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [LoggerRequestService],
    })
      .overrideProvider(ModuleRef)
      .useValue(moduleRefMock)
      .compile();

    service = module.get<LoggerRequestService>(LoggerRequestService);
  });

  describe("getContext", () => {
    // Given
    const asyncLocalStorageServiceMock = {
      get: jest.fn(),
    };
    const req = Symbol("req");
    beforeEach(() => {
      moduleRefMock.get.mockReturnValue(asyncLocalStorageServiceMock);
      asyncLocalStorageServiceMock.get.mockReturnValue(req);
    });
    it("should fetch AsyncLocalStorage from moduleRef", () => {
      // When
      service.getContext();

      // Then
      expect(moduleRefMock.get).toHaveBeenCalledExactlyOnceWith(
        AsyncLocalStorageService,
        {
          strict: false,
        },
      );
    });
  });
});
