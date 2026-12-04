import { CryptographyService } from "#libs/cryptography";
import { SessionService } from "#libs/session";
import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { CsrfBadTokenException } from "../exceptions";
import { CsrfService } from "./csrf.service";

const cryptographyServiceMock = {
  genRandomString: jest.fn(),
};

const sessionServiceMock = getSessionServiceMock();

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
  });

  describe("check()", () => {
    it("should throw an error if the CSRF token provided and the one stored in session are not the same", () => {
      // Given
      service.isValid = jest.fn().mockReturnValueOnce(false);

      // When / Then
      expect(() => service.check("some value")).toThrow(CsrfBadTokenException);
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
