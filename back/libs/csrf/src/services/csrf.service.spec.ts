import { CryptographyService } from "#libs/cryptography";
import { SessionService } from "#libs/session";
import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { CsrfService } from "./csrf.service";

const cryptographyServiceMock = {
  genRandomString: jest.fn(),
};

const randomStringMockValue = "randomStringMockValue";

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

    cryptographyServiceMock.genRandomString.mockReturnValue(
      randomStringMockValue,
    );
    sessionServiceMock.get.mockReturnValue(sessionDataMock);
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

    it("should validate the CSRF if the one provided and the one stored in sessions are the same", () => {
      // When
      const result = service.isValid(sessionDataMock.csrfToken);

      // Then
      expect(result).toBeTrue();
    });
  });
});
