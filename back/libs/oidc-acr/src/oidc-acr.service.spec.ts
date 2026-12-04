import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { getConfigMock } from "#mocks/config";
import { UserSession } from "#src";
import { Test, TestingModule } from "@nestjs/testing";
import { OidcAcrService } from "./oidc-acr.service";
import { ExtendedInteraction } from "./oidc-acr.type";

describe("OidcAcrService", () => {
  let service: OidcAcrService;

  const configServiceMock = getConfigMock();
  const loggerServiceMock = { warn: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [OidcAcrService, ConfigService, LoggerService],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .overrideProvider(LoggerService)
      .useValue(loggerServiceMock)
      .compile();

    service = module.get<OidcAcrService>(OidcAcrService);
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.clearAllMocks();

    configServiceMock.get.mockReturnValue({
      supportedAcrValues: [
        "eidas0",
        "eidas1",
        "eidas2",
        "eidas3",
        "eidas0-mfa",
        "eidas1-mfa",
      ],
      acrValuesThatRequireNewSession: ["eidas2", "eidas3"],
      defaultIdpId: "defaultIdpId",
    });
  });

  describe("getInteractionAcr()", () => {
    it("should return 'eidas0-mfa' if essential ACR is 'eidas0-mfa' and email is verified by PCF", () => {
      // Given
      const sessionDataMock: UserSession = {
        spEssentialAcr: "eidas0-mfa",
        idpAcr: "eidas0",
        isEmailVerifiedByPcf: true,
      };

      // When
      const result = service["getInteractionAcr"](sessionDataMock);

      // Then
      expect(result).toBe("eidas0-mfa");
    });

    it("should return undefined if essential ACR is 'eidas2' and email is verified by PCF", () => {
      // Given
      const sessionDataMock: UserSession = {
        spEssentialAcr: "eidas2",
        idpAcr: "eidas1",
        isEmailVerifiedByPcf: true,
      };

      // When
      const result = service["getInteractionAcr"](sessionDataMock);

      // Then
      expect(result).toBeUndefined();
    });
  });

  describe("getInteractionAmr()", () => {
    it("should add 'xda' to the amr of a cross-device authenticated session", () => {
      // Given
      const sessionDataMock: UserSession = {
        idpAmr: ["pwd"],
        isEmailVerifiedByPcf: true,
        isCrossDeviceAuthenticated: true,
      };

      // When
      const result = service["getInteractionAmr"](sessionDataMock);

      // Then
      expect(result).toEqual(["pwd", "mail", "xda"]);
    });

    it("should return only 'xda' for a cross-device authenticated session without idpAmr", () => {
      // Given
      const sessionDataMock: UserSession = {
        idpAmr: undefined,
        isCrossDeviceAuthenticated: true,
      };

      // When
      const result = service["getInteractionAmr"](sessionDataMock);

      // Then
      expect(result).toEqual(["xda"]);
    });

    it("should return undefined if idpAmr is undefined", () => {
      // Given
      const sessionDataMock: UserSession = {
        idpAmr: undefined,
        isEmailVerifiedByPcf: true,
      };

      // When
      const result = service["getInteractionAmr"](sessionDataMock);

      // Then
      expect(result).toBeUndefined();
    });

    it("should return idpAmr enriched with 'mail' if email is verified by PCF", () => {
      // Given
      const sessionDataMock: UserSession = {
        idpAmr: ["pwd"],
        isEmailVerifiedByPcf: true,
      };

      // When
      const result = service["getInteractionAmr"](sessionDataMock);

      // Then
      expect(result).toEqual(["pwd", "mail"]);
    });
  });

  describe("computeCanAcrBeSatisfiedByPcf", () => {
    it("should return false when spEssentialAcr is empty", () => {
      const result = service.computeCanAcrBeSatisfiedByPcf({
        spEssentialAcr: undefined,
        idpAmr: ["pwd"],
        isOtpEmailEnabled: true,
      });

      expect(result).toBe(false);
    });

    it("should return false when amr contains mail", () => {
      const result = service.computeCanAcrBeSatisfiedByPcf({
        spEssentialAcr: "eidas1-mfa",
        idpAmr: ["mail"],
        isOtpEmailEnabled: true,
      });

      expect(result).toBe(false);
    });

    it("should return false when isOtpEmailEnabled is false", () => {
      const result = service.computeCanAcrBeSatisfiedByPcf({
        spEssentialAcr: "eidas1-mfa",
        idpAmr: ["pwd"],
        isOtpEmailEnabled: false,
      });

      expect(result).toBe(false);
    });
  });

  describe("isEssentialAcrSatisfied()", () => {
    it("should return false when satisfied ACR requires a new session", () => {
      // Given
      const interactionMock = {
        uid: "123",
        params: {},
        prompt: {
          name: "login",
          reasons: ["essential_acr"],
          details: {
            acr: {
              essential: true,
              values: ["eidas2"],
            },
          },
        },
      } as unknown as ExtendedInteraction;

      const userSessionMock = {
        idpAcr: "eidas2",
        isEmailVerifiedByPcf: true,
        idpAmr: ["pwd"],
      } as Pick<UserSession, "idpAcr" | "isEmailVerifiedByPcf" | "idpAmr">;

      // When
      const result = service.isEssentialAcrSatisfied(
        interactionMock,
        userSessionMock,
      );

      // Then
      expect(result).toBe(false);
    });
  });

  describe("computeAreThereEssentialAcrRequested()", () => {
    it("should return false when prompt is not a login", () => {
      // Given
      const interactionMock = {
        prompt: {
          name: "interaction-check",
          reasons: ["other_reasons"],
        },
      } as undefined as ExtendedInteraction;

      // When
      const result =
        service["computeAreThereEssentialAcrRequested"](interactionMock);

      // Then
      expect(result).toBe(false);
    });
  });

  describe("getFilteredAcrParamsFromInteraction()", () => {
    it("should return nothing when none of the previous conditions are valid for defaultIdp", () => {
      // Given
      const interactionMock = {
        uid: "123",
        params: {
          client_id: "",
          redirect_uri: "",
          state: "",
          idp_hint: "",
          login_hint: "",
        },
        prompt: {
          name: "consent",
          reasons: [],
          details: {},
        },
      } as unknown as ExtendedInteraction;

      // When
      const result = service["getFilteredAcrParamsFromInteraction"](
        interactionMock,
        "defaultIdpId",
      );

      // Then
      expect(result).toEqual({});
    });
  });
});
