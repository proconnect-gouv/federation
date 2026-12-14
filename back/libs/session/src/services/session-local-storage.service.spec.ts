import { AsyncLocalStorageService } from "#libs/async-local-storage";
import { getAsyncLocalStorageMock } from "#mocks/async-local-storage";
import { Test, TestingModule } from "@nestjs/testing";
import { SessionLocalStorageService } from "./session-local-storage.service";

describe("SessionLocalStorageService", () => {
  let service: SessionLocalStorageService;

  const asyncLocalStorageMock = getAsyncLocalStorageMock();

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [SessionLocalStorageService, AsyncLocalStorageService],
    })
      .overrideProvider(AsyncLocalStorageService)
      .useValue(asyncLocalStorageMock)

      .compile();

    service = module.get<SessionLocalStorageService>(
      SessionLocalStorageService,
    );
  });

  describe("get", () => {
    // Given
    const moduleName = "moduleName";
    const key = "key";

    const sessionMock = {
      data: {
        [moduleName]: {
          [key]: Symbol("valueMock"),
        },
      },
      id: "sessionId",
      sync: true,
    };

    beforeEach(() => {
      service.getStore = jest.fn().mockReturnValueOnce(sessionMock);
    });

    it("should call getSession()", () => {
      // When
      service.get(moduleName, key);

      // Then
      expect(service.getStore).toHaveBeenCalledTimes(1);
    });

    it("should return value corresponding to the moduleName.key if there is a key argument", () => {
      // When
      const result = service.get(moduleName, key);

      // Then
      expect(result).toBe(sessionMock.data[moduleName][key]);
    });

    it("should return value corresponding to the moduleName if there is NO key argument", () => {
      // When
      const result = service.get(moduleName);

      // Then
      expect(result).toBe(sessionMock.data[moduleName]);
    });
  });

  describe("setByKey", () => {
    // Given
    const moduleName = "moduleName";
    const key = "key";
    const data = { nested: { value: "dataMock" } };

    it("should set a key with cloned given data in existing object", () => {
      // Given
      const session = {
        otherModule: {
          someKey: "someValue",
        },
        [moduleName]: {
          foo: "bar",
        },
      };

      // When
      service["setByKey"](moduleName, session, key, data);

      // Then
      expect(session).toEqual({
        otherModule: {
          someKey: "someValue",
        },
        [moduleName]: {
          foo: "bar",
          [key]: data,
        },
      });
      expect(session[moduleName][key].nested).not.toBe(data.nested);
    });
  });
});
