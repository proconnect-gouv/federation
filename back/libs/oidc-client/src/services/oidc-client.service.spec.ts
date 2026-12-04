import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { IDENTITY_PROVIDER_SERVICE } from "#libs/oidc-client/tokens/index";
import { getConfigMock } from "#mocks/config";
import { getLoggerMock } from "#mocks/logger";
import { Test, TestingModule } from "@nestjs/testing";
import * as classTransformer from "class-transformer";
import * as classValidator from "class-validator";
import * as openidClient from "openid-client";
import "reflect-metadata";
import * as rxjs from "rxjs";

import { getSessionServiceMock } from "#mocks/session";

import { HyyyperbridgeMessageType } from "#libs/hyyyperbridge";
import { SessionService } from "#libs/session";
import {
  HyyyperbridgeCsmrException,
  HyyyperbridgeMissingVariableException,
  HyyyperbridgeRabbitmqException,
  OidcClientIdpDisabledException,
  OidcClientIdpNotFoundException,
  OidcClientIssuerDiscoveryFailedException,
  OidcClientTokenFailedException,
  OidcClientTokenValidationFailedException,
  OidcClientUserinfoFailedException,
} from "../exceptions";
import { OidcClientService } from "./oidc-client.service";

const sessionMock = getSessionServiceMock();

jest.mock("openid-client");
jest.mock("rxjs", () => ({
  ...jest.requireActual("rxjs"),
  lastValueFrom: jest.fn(),
  timeout: jest.fn().mockReturnValue(jest.fn()),
}));
jest.mock("class-validator", () => ({
  ...jest.requireActual("class-validator"),
  validate: jest.fn(),
}));
jest.mock("class-transformer", () => ({
  ...jest.requireActual("class-transformer"),
  plainToInstance: jest.fn(),
}));

describe("OidcClientService", () => {
  let service: OidcClientService;

  const configServiceMock = getConfigMock();
  const loggerMock = getLoggerMock();

  const identityProviderMock = {
    getById: jest.fn(),
  };

  const idpMock = {
    active: true,
    discovery: true,
    discoveryUrl: "https://idp.test",
    federationClientMetadata: {
      client_id: "client-id",
      client_secret: "client-secret",
      id_token_signed_response_alg: "RS256",
      userinfo_signed_response_alg: "RS256",
    },
    supportEmail: "support@test.com",
    name: "IDP Name",
    title: "IDP Title",
    isMfaCompliant: true,
  };

  const brokerMock = {
    send: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OidcClientService,
        ConfigService,
        LoggerService,
        { provide: IDENTITY_PROVIDER_SERVICE, useValue: identityProviderMock },
        {
          provide: "HyyyperbridgeBroker",
          useValue: brokerMock,
        },
        SessionService,
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .overrideProvider(SessionService)
      .useValue(sessionMock)
      .compile();

    service = module.get<OidcClientService>(OidcClientService);
    configServiceMock.get.mockReturnValue({
      timeout: 6000,
      enableHyyyperbridge: false,
    });
  });

  describe("fetch", () => {
    const urlMock = "https://example.com/api";
    const optionsMock: RequestInit = {
      method: "GET",
      headers: { authorization: "Bearer token" },
    };

    describe("when useTheHyyyperbridge is true", () => {
      const requestTimeoutMock = 5000;
      const pipedObservableMock = Symbol("pipedObservable");

      beforeEach(() => {
        configServiceMock.get.mockImplementation((key: string) => {
          if (key === "HyyyperbridgeBroker") {
            return { requestTimeout: requestTimeoutMock };
          }
          return { timeout: 6000, enableHyyyperbridge: true };
        });
        brokerMock.send.mockReturnValue({
          pipe: jest.fn().mockReturnValue(pipedObservableMock),
        });
      });

      it("should throw HyyyperbridgeRabbitmqException when broker fails", async () => {
        // Given
        (rxjs.lastValueFrom as jest.Mock).mockRejectedValue(
          new Error("broker error"),
        );

        // When / Then
        await expect(service.fetch(true, urlMock, optionsMock)).rejects.toThrow(
          HyyyperbridgeRabbitmqException,
        );
      });

      it("should throw HyyyperbridgeMissingVariableException when envelope validation fails", async () => {
        // Given
        (rxjs.lastValueFrom as jest.Mock).mockResolvedValue({
          type: "invalid",
          data: {},
        });
        (classTransformer.plainToInstance as jest.Mock).mockReturnValueOnce({
          type: "invalid",
          data: {},
        });
        (classValidator.validate as jest.Mock).mockResolvedValueOnce([
          { error: "invalid envelope" },
        ]);

        // When / Then
        await expect(service.fetch(true, urlMock, optionsMock)).rejects.toThrow(
          HyyyperbridgeMissingVariableException,
        );
      });

      describe("when type is DATA", () => {
        const rawResponseData = {
          status: 200,
          statusText: "OK",
          headers: { "content-type": "application/json" },
          data: '{"result":"success"}',
        };

        it("should return a Response on valid data", async () => {
          // Given
          (rxjs.lastValueFrom as jest.Mock).mockResolvedValue({
            type: HyyyperbridgeMessageType.DATA,
            data: rawResponseData,
          });
          (classTransformer.plainToInstance as jest.Mock)
            .mockReturnValueOnce({
              type: HyyyperbridgeMessageType.DATA,
              data: rawResponseData,
            })
            .mockReturnValueOnce(rawResponseData);
          (classValidator.validate as jest.Mock)
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([]);

          // When
          const result = await service.fetch(true, urlMock, optionsMock);

          // Then
          expect(result).toBeInstanceOf(Response);
          expect(result.status).toBe(200);
          expect(result.statusText).toBe("OK");
          expect(await result.text()).toBe('{"result":"success"}');
        });

        it("should throw HyyyperbridgeMissingVariableException when response DTO validation fails", async () => {
          // Given
          (rxjs.lastValueFrom as jest.Mock).mockResolvedValue({
            type: HyyyperbridgeMessageType.DATA,
            data: rawResponseData,
          });
          (classTransformer.plainToInstance as jest.Mock)
            .mockReturnValueOnce({
              type: HyyyperbridgeMessageType.DATA,
              data: rawResponseData,
            })
            .mockReturnValueOnce(rawResponseData);
          (classValidator.validate as jest.Mock)
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ error: "invalid response" }]);

          // When / Then
          await expect(
            service.fetch(true, urlMock, optionsMock),
          ).rejects.toThrow(HyyyperbridgeMissingVariableException);
        });
      });

      describe("when type is ERROR", () => {
        const rawErrorData = {
          code: "ERR_001",
          reason: "Something failed",
          name: "TestError",
        };

        it("should throw HyyyperbridgeCsmrException on valid error data", async () => {
          // Given
          (rxjs.lastValueFrom as jest.Mock).mockResolvedValue({
            type: HyyyperbridgeMessageType.ERROR,
            data: rawErrorData,
          });
          (classTransformer.plainToInstance as jest.Mock)
            .mockReturnValueOnce({
              type: HyyyperbridgeMessageType.ERROR,
              data: rawErrorData,
            })
            .mockReturnValueOnce(rawErrorData);
          (classValidator.validate as jest.Mock)
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([]);

          // When / Then
          await expect(
            service.fetch(true, urlMock, optionsMock),
          ).rejects.toThrow(HyyyperbridgeCsmrException);
        });

        it("should throw HyyyperbridgeMissingVariableException when error DTO validation fails", async () => {
          // Given
          (rxjs.lastValueFrom as jest.Mock).mockResolvedValue({
            type: HyyyperbridgeMessageType.ERROR,
            data: rawErrorData,
          });
          (classTransformer.plainToInstance as jest.Mock)
            .mockReturnValueOnce({
              type: HyyyperbridgeMessageType.ERROR,
              data: rawErrorData,
            })
            .mockReturnValueOnce(rawErrorData);
          (classValidator.validate as jest.Mock)
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ error: "invalid error" }]);

          // When / Then
          await expect(
            service.fetch(true, urlMock, optionsMock),
          ).rejects.toThrow(HyyyperbridgeMissingVariableException);
        });
      });
    });
  });

  describe("getProviderConfig", () => {
    beforeEach(() => {
      (openidClient.ClientSecretPost as jest.Mock).mockReturnValue(jest.fn());
    });

    it("should throw OidcClientIdpNotFoundException if IDP not found", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue(null);

      // When / Then
      await expect(service.getProviderConfig("idp-id")).rejects.toThrow(
        OidcClientIdpNotFoundException,
      );
    });

    it("should throw OidcClientIdpDisabledException if IDP not active", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue({
        ...idpMock,
        active: false,
      });

      // When / Then
      await expect(service.getProviderConfig("idp-id")).rejects.toThrow(
        OidcClientIdpDisabledException,
      );
    });

    it("should set customFetch on non-discovery config routed through hyyyperbridge when enableHyyyperbridge and useTheHyyyperbridge are both true", async () => {
      // Given
      configServiceMock.get.mockReturnValue({
        timeout: 6000,
        enableHyyyperbridge: true,
      });
      const idp = { ...idpMock, discovery: false, useTheHyyyperbridge: true };
      const configMock: Record<string | symbol, any> = {};
      identityProviderMock.getById.mockResolvedValue(idp);
      (openidClient.Configuration as jest.Mock).mockReturnValue(configMock);
      jest.spyOn(service, "fetch").mockResolvedValue(new Response());

      // When
      await service.getProviderConfig("idp-id");
      configMock[openidClient.customFetch]("url", {});

      // Then
      expect(service.fetch).toHaveBeenCalledWith(true, "url", {});
    });

    it("should throw OidcClientIssuerDiscoveryFailedException on discovery failure", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue(idpMock);
      (openidClient.discovery as jest.Mock).mockRejectedValue(
        new Error("discovery failed", { cause: new Response() }),
      );

      // When / Then
      await expect(service.getProviderConfig("idp-id")).rejects.toThrow(
        OidcClientIssuerDiscoveryFailedException,
      );
    });

    it("should pass useTheHyyyperbridge as true when enableHyyyperbridge and idp.useTheHyyyperbridge are both true", async () => {
      // Given
      configServiceMock.get.mockReturnValue({
        timeout: 6000,
        enableHyyyperbridge: true,
      });
      const idpWithHyyyperbridge = {
        ...idpMock,
        useTheHyyyperbridge: true,
      };
      identityProviderMock.getById.mockResolvedValue(idpWithHyyyperbridge);
      (openidClient.discovery as jest.Mock).mockResolvedValue({});

      // When
      await service.getProviderConfig("idp-id");

      // Then
      expect(openidClient.discovery).toHaveBeenCalledWith(
        expect.any(URL),
        expect.any(String),
        expect.any(Object),
        expect.any(Function),
        expect.objectContaining({
          timeout: 6000,
          [openidClient.customFetch]: expect.any(Function),
        }),
      );
    });
  });

  describe("getAuthorizationUrl", () => {
    const authorizationParams = { login_hint: "test@yopmail.com" };
    beforeEach(() => {
      identityProviderMock.getById.mockResolvedValue(idpMock);
      (openidClient.discovery as jest.Mock).mockResolvedValue({});
      (openidClient.randomNonce as jest.Mock).mockReturnValue("test-nonce");
      (openidClient.randomState as jest.Mock).mockReturnValue("test-state");
      (openidClient.buildAuthorizationUrl as jest.Mock).mockReturnValue(
        new URL("https://auth.test"),
      );
      configServiceMock.get.mockReturnValue({
        redirectUri: "https://rp.test/cb",
      });
    });

    it("should set the id_token acr requested claim to null if the idp is not compliant", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue({
        ...idpMock,
        isMfaCompliant: false,
      });
      configServiceMock.get.mockReturnValue({
        redirectUri: "https://rp.test/callback",
      });
      jest.spyOn(OidcClientService, "objToUrlParams");

      // When
      await service.getAuthorizationUrl(
        "idp-id",
        {
          acrClaims: { essential: true, values: ["eidas0", "eidas0-mfa"] },
          acrValues: undefined,
        },
        {},
      );

      // Then
      expect(OidcClientService.objToUrlParams).toHaveBeenCalledWith(
        expect.objectContaining({
          claims: {
            id_token: {
              acr: null,
              amr: null,
            },
          },
        }),
      );
    });

    it("should handle EntraID specific scope and remove claims", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue({
        ...idpMock,
        isEntraID: true,
      });

      // When
      await service.getAuthorizationUrl(
        "idp-id",
        {
          acrClaims: { essential: true, values: ["foo"] },
          acrValues: undefined,
        },
        authorizationParams,
      );

      // Then
      expect(openidClient.buildAuthorizationUrl).toHaveBeenCalled();
    });
  });

  describe("getToken", () => {
    const reqMock = {
      protocol: "https",
      get: () => "rp.test",
      originalUrl: "/callback",
    };

    const tokensMock = {
      claims: jest.fn().mockReturnValue({ sub: "user-sub" }),
      access_token: "access-token",
      id_token: "id-token",
    };

    beforeEach(() => {
      identityProviderMock.getById.mockResolvedValue(idpMock);
      (openidClient.discovery as jest.Mock).mockResolvedValue({});
      (classValidator.validate as jest.Mock).mockResolvedValue([]);
      (classTransformer.plainToInstance as jest.Mock).mockImplementation(
        (_, obj) => {
          // Ensure claims property is present
          return { ...obj, claims: obj.claims || {} };
        },
      );
    });

    it("should throw OidcClientTokenFailedException on other errors", async () => {
      // Given
      (openidClient.authorizationCodeGrant as jest.Mock).mockRejectedValue(
        new Error("Token error", { cause: new Response() }),
      );

      // When / Then
      await expect(
        service.getToken({
          idpId: "idp-id",
          req: reqMock as any,
          idpState: "state",
          idpNonce: "nonce",
          spId: "sp-id",
          spName: "sp-name",
        }),
      ).rejects.toThrow(OidcClientTokenFailedException);
    });

    it("should throw OidcClientTokenValidationFailedException on validation errors", async () => {
      // Given
      (openidClient.authorizationCodeGrant as jest.Mock).mockResolvedValue(
        tokensMock,
      );
      (classValidator.validate as jest.Mock).mockResolvedValue([
        { error: "validation error" },
      ]);

      // When / Then
      await expect(
        service.getToken({
          idpId: "idp-id",
          req: reqMock as any,
          idpState: "state",
          idpNonce: "nonce",
          spId: "sp-id",
          spName: "sp-name",
        }),
      ).rejects.toThrow(OidcClientTokenValidationFailedException);
    });

    it("should map EntraID acrs to eidas levels", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue({
        ...idpMock,
        isEntraID: true,
      });
      const tokensWithAcrs = {
        ...tokensMock,
        claims: jest
          .fn()
          .mockReturnValue({ sub: "user-sub", acrs: ["c2", "other"] }),
      };
      (openidClient.authorizationCodeGrant as jest.Mock).mockResolvedValue(
        tokensWithAcrs,
      );

      // When
      const result = await service.getToken({
        idpId: "idp-id",
        req: reqMock as any,
        idpState: "state",
        idpNonce: "nonce",
        spId: "sp-id",
        spName: "sp-name",
      });

      // Then
      expect(result.claims.acr).toBe("eidas2");
    });

    it("should map EntraID acrs to eidas 1 if not recognized", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue({
        ...idpMock,
        isEntraID: true,
      });
      const tokensWithAcrs = {
        ...tokensMock,
        claims: jest.fn().mockReturnValue({ sub: "user-sub", acrs: ["p1"] }),
      };
      (openidClient.authorizationCodeGrant as jest.Mock).mockResolvedValue(
        tokensWithAcrs,
      );

      // When
      const result = await service.getToken({
        idpId: "idp-id",
        req: reqMock as any,
        idpState: "state",
        idpNonce: "nonce",
        spId: "sp-id",
        spName: "sp-name",
      });

      // Then
      expect(result.claims.acr).toBe("eidas1");
    });
  });

  describe("getUserinfo", () => {
    const claimsMock = { sub: "user-sub", email: "user@test.com" } as any;

    beforeEach(() => {
      identityProviderMock.getById.mockResolvedValue(idpMock);
      (openidClient.discovery as jest.Mock).mockResolvedValue({});
    });

    it("should throw OidcClientUserinfoFailedException on error", async () => {
      // Given
      (openidClient.fetchUserInfo as jest.Mock).mockRejectedValue(
        new Error("Userinfo error", { cause: new Response() }),
      );

      // When / Then
      await expect(
        service.getUserinfo({
          idpId: "idp-id",
          accessToken: "access-token",
          claims: claimsMock,
        }),
      ).rejects.toThrow(OidcClientUserinfoFailedException);
    });

    it("should merge claims from ID token for EntraID when missing in userinfo", async () => {
      // Given
      identityProviderMock.getById.mockResolvedValue({
        ...idpMock,
        isEntraID: true,
      });
      const userinfoMock = { sub: "user-sub" };
      (openidClient.fetchUserInfo as jest.Mock).mockResolvedValue(userinfoMock);

      // When
      const result = await service.getUserinfo({
        idpId: "idp-id",
        accessToken: "access-token",
        claims: claimsMock,
      });

      // Then
      expect(result.email).toBe("user@test.com");
      expect(loggerMock.info).toHaveBeenCalledWith({
        code: "oidc-client-info:get-patched-userinfo",
        plainIdpIdentity: result,
      });
    });
  });

  describe("getEndSessionUrl", () => {
    beforeEach(() => {
      identityProviderMock.getById.mockResolvedValue(idpMock);
      (openidClient.discovery as jest.Mock).mockResolvedValue({});
      configServiceMock.get.mockReturnValue({
        postLogoutRedirectUri: "https://rp.test/logout",
      });
    });

    it("should return null and log warning on error", async () => {
      // Given
      (openidClient.buildEndSessionUrl as jest.Mock).mockImplementation(() => {
        throw new Error("End session error");
      });

      // When
      const result = await service.getEndSessionUrl({
        idpId: "idp-id",
        idTokenHint: "id-token-hint",
      });

      // Then
      expect(result).toBeNull();
      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "get-end-session-url-failed",
        originalError: expect.any(Error),
      });
    });

    it("should return end session URL without client_id parameter", async () => {
      // Given
      (openidClient.buildEndSessionUrl as jest.Mock).mockReturnValue(
        new URL("https://logout.test?other=param&client_id=client-id"),
      );

      // When
      const result = await service.getEndSessionUrl({
        idpId: "idp-id",
        idTokenHint: "id-token-hint",
      });

      // Then
      expect(result).toBe("https://logout.test/?other=param");
      expect(result).not.toContain("client_id");
    });
  });
});
