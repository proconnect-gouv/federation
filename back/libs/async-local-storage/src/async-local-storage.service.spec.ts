import { Test, TestingModule } from "@nestjs/testing";
import { AsyncLocalStorage } from "async_hooks";
import { AsyncLocalStorageService } from "./async-local-storage.service";
import { AsyncLocalStorageNotFoundException } from "./exceptions";

describe("AsyncLocalStorageService", () => {
  let service: AsyncLocalStorageService<{ key: unknown }>;

  const mapMock = {
    set: jest.fn(),
    get: jest.fn(),
  } as unknown as Map<string, unknown>;

  const asyncLocalStorageMock = {
    run: jest.fn(),
    getStore: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [AsyncLocalStorageService],
    }).compile();

    service = module.get<AsyncLocalStorageService<{ key: unknown }>>(
      AsyncLocalStorageService,
    );
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("Mocked Storage", () => {
    beforeEach(() => {
      asyncLocalStorageMock.getStore.mockReturnValue(mapMock);

      service["storage"] =
        asyncLocalStorageMock as unknown as AsyncLocalStorage<
          Map<string, unknown>
        >;
    });

    describe("mandatory", () => {
      it("should throw an AsyncLocalStorageNotFoundException if the storage is not found", () => {
        // Given
        service["storage"] = undefined;

        // When / Then
        expect(() => service.mandatory).toThrowError(
          AsyncLocalStorageNotFoundException,
        );
      });

      it("should return the service if the storage is found", () => {
        // When
        const result = service.mandatory;

        // Then
        expect(result).toEqual(service);
      });
    });
  });
});
