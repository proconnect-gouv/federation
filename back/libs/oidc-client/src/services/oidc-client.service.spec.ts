import { ConfigService } from "#libs/config";
import { HyyyperbridgeMessageType } from "#libs/hyyyperbridge";
import { LoggerService } from "#libs/logger";
import { IDENTITY_PROVIDER_SERVICE } from "#libs/oidc-client/tokens/index";
import { SessionService } from "#libs/session";
import {
  IdentityProvidersMock,
  loginAtIdentityProvider,
} from "#mocks/oidc-client";
import { Test } from "@nestjs/testing";
import { from, of, throwError } from "rxjs";

import {
  HyyyperbridgeCsmrException,
  HyyyperbridgeMissingVariableException,
  HyyyperbridgeRabbitmqException,
} from "../exceptions";
import { OidcClientService } from "./oidc-client.service";

describe("OidcClientService", () => {
  const issuer = "https://fia-unitaire.docker.dev-franceconnect.fr";
  const identityProviderWithoutDiscovery = {
    active: true,
    discovery: false,
    discoveryUrl: `${issuer}/.well-known/openid-configuration`,
    federationClientMetadata: {
      client_id: "myclientidforfiaunitaire",
      client_secret: "client-secret",
      id_token_signed_response_alg: "ES256",
    },
    federationServerMetadata: {
      authorization_endpoint: `${issuer}/authorize`,
      issuer,
      jwks_uri: `${issuer}/jwks`,
      token_endpoint: `${issuer}/token`,
      userinfo_endpoint: `${issuer}/userinfo`,
    },
    isEntraID: false,
    isMfaCompliant: true,
    name: "fia-unitaire",
    supportEmail: "support@fia-unitaire.fr",
    title: "Identity Provider unitaire",
    uid: "fia-unitaire",
    useTheHyyyperbridge: false,
  };
  const configuration = {
    App: { idpMfaComplianceForcingEmailSuffix: "+mfa" },
    HyyyperbridgeBroker: { requestTimeout: 5000 },
    OidcClient: {
      enableHyyyperbridge: true,
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
      redirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/oidc-callback",
      timeout: 6,
    },
  };
  const brokerMock = { send: jest.fn() };
  const loggerMock = { error: jest.fn(), info: jest.fn(), warn: jest.fn() };

  async function createService(identityProvider: object) {
    const module = await Test.createTestingModule({
      providers: [
        OidcClientService,
        {
          provide: ConfigService,
          useValue: {
            get: (path: keyof typeof configuration) => configuration[path],
          },
        },
        {
          provide: IDENTITY_PROVIDER_SERVICE,
          useValue: { getById: async () => identityProvider },
        },
        { provide: LoggerService, useValue: loggerMock },
        { provide: "HyyyperbridgeBroker", useValue: brokerMock },
        { provide: SessionService, useValue: { get: () => undefined } },
      ],
    }).compile();
    return module.get(OidcClientService);
  }

  function identityProvidersMock(account = {}) {
    return new IdentityProvidersMock({
      account,
      identityProviders: [
        {
          clientID: "myclientidforfiaunitaire",
          id_token_signed_response_alg: "ES256",
          url: issuer,
          userinfo_signed_response_alg: "",
        },
      ],
    });
  }

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe("getAuthorizationUrl()", () => {
    async function requestedAcr(
      identityProvider: object,
      acrParams: Parameters<OidcClientService["getAuthorizationUrl"]>[1],
      loginHint = "angela@fia-unitaire.fr",
    ) {
      const service = await createService(identityProvider);
      const { authorizationUrl } = await service.getAuthorizationUrl(
        "fia-unitaire",
        acrParams,
        { login_hint: loginHint },
      );
      const claims = new URL(authorizationUrl).searchParams.get("claims");
      return JSON.parse(claims).id_token.acr;
    }

    it("forwards the acr required by the service provider to an MFA compliant identity provider", async () => {
      // When
      const acr = await requestedAcr(identityProviderWithoutDiscovery, {
        acrClaims: { essential: true, value: "eidas2" },
      });

      // Then
      expect(acr).toEqual({ essential: true, value: "eidas2" });
    });

    it("requires at least eidas1 from an MFA compliant identity provider when the service provider requires no acr", async () => {
      // When
      const acr = await requestedAcr(identityProviderWithoutDiscovery, {});

      // Then
      expect(acr).toEqual({
        essential: true,
        values: ["eidas1", "eidas1-mfa", "eidas2", "eidas3"],
      });
    });

    it("requires at least eidas1 without eidas1-mfa from an identity provider that is not MFA compliant", async () => {
      // When
      const acr = await requestedAcr(
        { ...identityProviderWithoutDiscovery, isMfaCompliant: false },
        { acrClaims: { essential: true, value: "eidas1-mfa" } },
      );

      // Then
      expect(acr).toEqual({
        essential: true,
        values: ["eidas1", "eidas2", "eidas3"],
      });
    });

    it("considers an identity provider MFA compliant for an email forcing it", async () => {
      // When
      const acr = await requestedAcr(
        { ...identityProviderWithoutDiscovery, isMfaCompliant: false },
        { acrClaims: { essential: true, value: "eidas1-mfa" } },
        "angela+mfa@fia-unitaire.fr",
      );

      // Then
      expect(acr).toEqual({ essential: true, value: "eidas1-mfa" });
    });
  });

  describe("through the hyyyperbridge", () => {
    const url = `${issuer}/token`;
    const options: RequestInit = {
      body: '{"key":"value"}',
      headers: { "content-type": "application/json" },
      method: "POST",
    };

    function brokerProxying(fake: IdentityProvidersMock) {
      return (
        _command: string,
        {
          data,
          headers,
          method,
          url,
        }: {
          data?: string;
          headers: HeadersInit;
          method: string;
          url: string;
        },
      ) =>
        from(
          fake
            .fetch(false, url, { body: data, headers, method })
            .then(async (response) => ({
              data: {
                data: await response.text(),
                headers: Object.fromEntries(response.headers.entries()),
                status: response.status,
                statusText: response.statusText,
              },
              type: HyyyperbridgeMessageType.DATA,
            })),
        );
    }

    it("sends the request to the broker with the identity accept-encoding", async () => {
      const service = await createService(identityProviderWithoutDiscovery);
      brokerMock.send.mockReturnValue(
        of({
          data: { data: "ok", headers: {}, status: 200, statusText: "OK" },
          type: HyyyperbridgeMessageType.DATA,
        }),
      );

      await service.fetch(true, url, options);

      expect(brokerMock.send).toHaveBeenCalledWith("HTTP_PROXY", {
        data: '{"key":"value"}',
        headers: {
          "accept-encoding": "identity",
          "content-type": "application/json",
        },
        method: "POST",
        url,
      });
    });

    it("throws HyyyperbridgeRabbitmqException when the broker fails", async () => {
      const service = await createService(identityProviderWithoutDiscovery);
      brokerMock.send.mockReturnValue(
        throwError(() => new Error("broker error")),
      );

      await expect(service.fetch(true, url, options)).rejects.toThrow(
        HyyyperbridgeRabbitmqException,
      );
    });

    it.each([
      { data: {}, type: "invalid" },
      { data: { status: "200" }, type: HyyyperbridgeMessageType.DATA },
      { data: { code: 1 }, type: HyyyperbridgeMessageType.ERROR },
    ])(
      "throws HyyyperbridgeMissingVariableException on the malformed message %o",
      async (message) => {
        const service = await createService(identityProviderWithoutDiscovery);
        brokerMock.send.mockReturnValue(of(message));

        await expect(service.fetch(true, url, options)).rejects.toThrow(
          HyyyperbridgeMissingVariableException,
        );
      },
    );

    it("throws HyyyperbridgeCsmrException carrying the error the broker relays", async () => {
      const service = await createService(identityProviderWithoutDiscovery);
      brokerMock.send.mockReturnValue(
        of({
          data: {
            code: "ERR_001",
            name: "TestError",
            reason: "Something failed",
          },
          type: HyyyperbridgeMessageType.ERROR,
        }),
      );

      const error = await service.fetch(true, url, options).catch((e) => e);

      expect(error).toBeInstanceOf(HyyyperbridgeCsmrException);
      expect(error).toMatchObject({
        name: "TestError",
        reason: "Something failed",
        reference: "ERR_001",
      });
    });

    it("discovers an identity provider through the broker", async () => {
      const service = await createService({
        ...identityProviderWithoutDiscovery,
        discovery: true,
        useTheHyyyperbridge: true,
      });
      brokerMock.send.mockImplementation(
        brokerProxying(identityProvidersMock()),
      );

      const { config } = await service.getProviderConfig("fia-unitaire");

      expect(config.serverMetadata().issuer).toBe(issuer);
    });

    it("fetches the userinfo of an identity provider without discovery through the broker", async () => {
      const service = await createService({
        ...identityProviderWithoutDiscovery,
        useTheHyyyperbridge: true,
      });
      brokerMock.send.mockImplementation(
        brokerProxying(identityProvidersMock()),
      );
      const { authorizationUrl } = await service.getAuthorizationUrl(
        "fia-unitaire",
        {},
        { login_hint: "angela@fia-unitaire.fr" },
      );
      const { code } = loginAtIdentityProvider(authorizationUrl, {});

      const userinfo = await service.getUserinfo({
        accessToken: code,
        claims: {
          aud: "myclientidforfiaunitaire",
          exp: 0,
          iat: 0,
          iss: issuer,
          sub: "angela@fia-unitaire.fr",
        },
        idpId: "fia-unitaire",
      });

      expect(userinfo).toEqual({
        email: "angela@fia-unitaire.fr",
        given_name: "Angela Claire Louise",
        sub: "angela@fia-unitaire.fr",
        uid: "1",
        usual_name: "DUBOIS",
      });
    });
  });
});
