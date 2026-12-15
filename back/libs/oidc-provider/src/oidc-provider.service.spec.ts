import { LoggerService } from "#libs/logger";
import { RedisService } from "#libs/redis";
import { SessionService } from "#libs/session";
import { getLoggerMock } from "#mocks/logger";
import { getRedisServiceMock } from "#mocks/redis";
import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { OidcProviderInitialisationException } from "./exceptions";
import { OidcProviderService } from "./oidc-provider.service";
import { OidcProviderClientSecretService } from "./services/oidc-provider-client-secret.service";
import { OidcProviderConfigService } from "./services/oidc-provider-config.service";
import { OidcProviderGrantIdentityService } from "./services/oidc-provider-grant-identity.service";

describe("OidcProviderService", () => {
  let service: OidcProviderService;

  const loggerMock = getLoggerMock();

  const ProviderProxyMock = class {
    callback = jest.fn();
    on = jest.fn();
  } as any;

  const BadProviderProxyMock = class {
    constructor() {
      throw Error("not Working");
    }
  } as any;

  const configServiceMock = {
    get: jest.fn(),
  };
  const oidcProviderRedisAdapterMock = class AdapterMock {};
  const configOidcProviderMock = {
    prefix: "/api",
    issuer: "http://foo.bar",
    configuration: {
      adapter: oidcProviderRedisAdapterMock,
      jwks: { keys: [] },
      features: {
        devInteractions: { enabled: false },
      },
      cookies: {
        keys: ["foo"],
      },
    },
  };

  const serviceProviderListMock = [{ name: "my SP" }];
  const serviceProviderServiceMock = {
    getList: jest.fn(),
    getById: jest.fn(),
  };

  const useSpy = jest.fn();

  const providerMock = {
    middlewares: [],
    use: (middleware) => {
      providerMock.middlewares.push(middleware);
      useSpy();
    },
    on: jest.fn(),
    interactionDetails: jest.fn(),
    interactionFinished: jest.fn(),
    Grant: jest.fn(),
  };

  const redisMock = getRedisServiceMock();
  const sessionServiceMock = getSessionServiceMock();

  const oidcProviderConfigServiceMock = {
    getConfig: jest.fn(),
  };

  const clientSecretServiceMock = {
    acceptPreviousClientSecret: jest.fn(),
  };

  const grantIdentityServiceMock = {
    save: jest.fn(),
    find: jest.fn(),
  };

  const grantMock = {
    addOIDCScope: jest.fn(),
    addOIDCClaims: jest.fn(),
    save: jest.fn(),
    remainingTTL: 43200,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoggerService,
        OidcProviderService,
        RedisService,
        OidcProviderConfigService,
        SessionService,
        OidcProviderGrantIdentityService,
        OidcProviderClientSecretService,
      ],
    })
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .overrideProvider(RedisService)
      .useValue(redisMock)
      .overrideProvider(OidcProviderConfigService)
      .useValue(oidcProviderConfigServiceMock)
      .overrideProvider(SessionService)
      .useValue(sessionServiceMock)
      .overrideProvider(OidcProviderGrantIdentityService)
      .useValue(grantIdentityServiceMock)
      .overrideProvider(OidcProviderClientSecretService)
      .useValue(clientSecretServiceMock)
      .compile();

    service = module.get<OidcProviderService>(OidcProviderService);
    jest.resetAllMocks();

    configServiceMock.get.mockImplementation((module) => {
      switch (module) {
        case "OidcProvider":
          return configOidcProviderMock;
      }
    });

    service["provider"] = providerMock as any;

    serviceProviderServiceMock.getById.mockResolvedValue(
      serviceProviderListMock[0],
    );
    serviceProviderServiceMock.getList.mockResolvedValue(
      serviceProviderListMock,
    );
  });

  describe("onModuleInit", () => {
    beforeEach(() => {
      // Given
      oidcProviderConfigServiceMock.getConfig.mockReturnValueOnce(
        configOidcProviderMock,
      );
      oidcProviderConfigServiceMock.getConfig.mockImplementation(() => ({
        paramsMock: "paramMocks",
      }));
      service["getConfig"] = jest.fn().mockResolvedValue({
        ...configOidcProviderMock,
      });
      service["registerMiddlewares"] = jest.fn();
    });

    it("should accept the previous client secret of the service providers", () => {
      // Given
      service["ProviderProxy"] = ProviderProxyMock;
      // When
      service.onModuleInit();
      // Then
      expect(
        clientSecretServiceMock.acceptPreviousClientSecret,
      ).toHaveBeenCalledWith(service["provider"]);
    });

    it("should throw if provider can not be instantied", () => {
      // Given
      service["ProviderProxy"] = BadProviderProxyMock;
      // Then
      expect(() => service.onModuleInit()).toThrow(
        OidcProviderInitialisationException,
      );
    });
  });

  describe("getProvider", () => {
    it("should return the oidc-provider instance", () => {
      // When
      const result = service.getProvider();
      // Then
      expect(result).toBe(service["provider"]);
    });
  });

  describe("abortInteraction", () => {
    it("should have called this.provider.interactionFinished with parameters if retry params is false", async () => {
      // given
      const resMock = Symbol("mock result");
      const reqMock = Symbol("mock request");
      const mockErr = "this is an error message";
      const mockErrDescription = "this is an error description";

      // when
      await service.abortInteraction(reqMock, resMock, {
        error: mockErr,
        error_description: mockErrDescription,
      });

      // then
      expect(providerMock.interactionFinished).toHaveBeenCalledTimes(1);
      expect(providerMock.interactionFinished).toHaveBeenCalledWith(
        reqMock,
        resMock,
        {
          error: mockErr,
          error_description: mockErrDescription,
        },
      );
    });

    it("should have called this.provider.interactionFinished with error undefined if retry params is true", async () => {
      // given
      const resMock = Symbol("mock result");
      const reqMock = Symbol("mock request");

      // when
      await service.abortInteraction(
        reqMock,
        resMock,
        {
          error: "error",
          error_description: "error description",
        },
        true,
      );

      // then
      expect(providerMock.interactionFinished).toHaveBeenCalledTimes(1);
      expect(providerMock.interactionFinished).toHaveBeenCalledWith(
        reqMock,
        resMock,
        {
          error: undefined,
        },
      );
    });
  });

  describe("finishInteraction()", () => {
    // Given
    const reqMock = {
      fc: { interactionId: "interactiondMockValue" },
    };
    const resMock = {};
    const spIdentityMock = { sub: "test-sub" };

    beforeEach(() => {
      sessionServiceMock.getId.mockReturnValue("sessionId");
      sessionServiceMock.get.mockReturnValueOnce({
        spIdentity: spIdentityMock,
      });
      providerMock.interactionDetails.mockResolvedValue({
        params: { client_id: "client-id", scope: "openid email" },
      });
      providerMock.Grant.mockImplementation(() => grantMock);
      grantMock.save.mockResolvedValue("grant-id");
    });

    it("should finish interaction with a new grant", async () => {
      // Given
      const resultMock = {
        consent: { grantId: "grant-id" },
        login: {
          accountId: spIdentityMock.sub,
          acr: "acrValue",
          amr: ["amrValue"],
          ts: expect.any(Number),
          remember: false,
        },
      };
      providerMock.interactionFinished.mockResolvedValueOnce("ignoredValue");
      // When
      await service.finishInteraction(reqMock, resMock, {
        amr: ["amrValue"],
        acr: "acrValue",
      });

      // Then
      expect(providerMock.Grant).toHaveBeenCalledWith({
        accountId: spIdentityMock.sub,
        clientId: "client-id",
      });
      expect(grantMock.addOIDCScope).toHaveBeenCalledWith("openid email");
      expect(grantMock.addOIDCClaims).not.toHaveBeenCalled();
      expect(providerMock.interactionFinished).toHaveBeenCalledTimes(1);
      expect(providerMock.interactionFinished).toHaveBeenCalledWith(
        reqMock,
        resMock,
        resultMock,
      );
    });

    // FIXME: integration specs only compare auth_time values with each other, so only this case catches an auth_time in milliseconds
    it("should set the login time to the time of the authentication at the IdP", async () => {
      // Given
      sessionServiceMock.get.mockReset().mockReturnValueOnce({
        spIdentity: spIdentityMock,
        authTime: 1_700_000_000,
      });

      // When
      await service.finishInteraction(reqMock, resMock, {
        amr: ["amrValue"],
        acr: "acrValue",
      });

      // Then
      expect(providerMock.interactionFinished).toHaveBeenCalledWith(
        reqMock,
        resMock,
        expect.objectContaining({
          login: expect.objectContaining({ ts: 1_700_000_000 }),
        }),
      );
    });

    it("should store the identity of the grant for the grant TTL", async () => {
      // When
      await service.finishInteraction(reqMock, resMock, {
        amr: ["amrValue"],
        acr: "acrValue",
      });

      // Then
      expect(grantIdentityServiceMock.save).toHaveBeenCalledWith(
        "grant-id",
        { spIdentity: spIdentityMock, sessionId: "sessionId" },
        43200,
      );
    });

    it("should grant the claims requested with the claims parameter", async () => {
      // Given
      providerMock.interactionDetails.mockResolvedValue({
        params: {
          client_id: "client-id",
          scope: "openid",
          claims: JSON.stringify({
            id_token: { amr: { essential: true } },
            userinfo: { siret: null },
          }),
        },
      });

      // When
      await service.finishInteraction(reqMock, resMock, {
        amr: ["amrValue"],
        acr: "acrValue",
      });

      // Then
      expect(grantMock.addOIDCClaims).toHaveBeenCalledWith(["amr", "siret"]);
    });

    it("should grant the userinfo claims of a claims parameter without id_token", async () => {
      // Given
      providerMock.interactionDetails.mockResolvedValue({
        params: {
          client_id: "client-id",
          scope: "openid",
          claims: JSON.stringify({ userinfo: { siret: null } }),
        },
      });

      // When
      await service.finishInteraction(reqMock, resMock, {
        amr: ["amrValue"],
        acr: "acrValue",
      });

      // Then
      expect(grantMock.addOIDCClaims).toHaveBeenCalledWith(["siret"]);
    });

    it("should grant the id_token claims of a claims parameter without userinfo", async () => {
      // Given
      providerMock.interactionDetails.mockResolvedValue({
        params: {
          client_id: "client-id",
          scope: "openid",
          claims: JSON.stringify({ id_token: { amr: { essential: true } } }),
        },
      });

      // When
      await service.finishInteraction(reqMock, resMock, {
        amr: ["amrValue"],
        acr: "acrValue",
      });

      // Then
      expect(grantMock.addOIDCClaims).toHaveBeenCalledWith(["amr"]);
    });

    it("should still write the sub alias for the pods of the previous release", async () => {
      // When
      await service.finishInteraction(reqMock, resMock, {
        amr: ["amrValue"],
        acr: "acrValue",
      });

      // Then
      expect(sessionServiceMock.setAlias).toHaveBeenCalledWith(
        spIdentityMock.sub,
        "sessionId",
      );
    });
  });
});
