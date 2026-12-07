import { CryptographyService } from "#libs/cryptography";
import { SessionService } from "#libs/session";
import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { CsrfService } from "./csrf.service";

const cryptographyServiceMock = {
  genRandomString: jest.fn(),
};

const sessionServiceMock = getSessionServiceMock();

const sessionDataMock = {
  csrfToken: "csrfToken Value",
};

describe("CsrfService", () => {
  let service: CsrfService;

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [CsrfService, CryptographyService, SessionService],
    })
      .overrideProvider(CryptographyService)
      .useValue(cryptographyServiceMock)
      .overrideProvider(SessionService)
      .useValue(sessionServiceMock)
      .compile();

    service = module.get<CsrfService>(CsrfService);

    sessionServiceMock.get.mockReturnValue(sessionDataMock);
  });

  describe("getOrCreate()", () => {
    it("should return the stored CSRF Token string value if present", () => {
      // Given
      sessionServiceMock.get.mockReturnValue(sessionDataMock);

      // When
      const result = service.getOrCreate();
      // Then
      expect(result).toBe(sessionDataMock.csrfToken);
    });
  });

  describe("isValid()", () => {
    it("should return false if the session is not defined", () => {
      // Given
      sessionServiceMock.get.mockReturnValueOnce(undefined);

      // When
      const result = service.isValid("some value");

      // Then
      expect(result).toBeFalse();
    });
  });
});
