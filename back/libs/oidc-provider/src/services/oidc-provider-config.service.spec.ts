import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { SERVICE_PROVIDER_SERVICE_TOKEN } from "#libs/oidc";
import { SessionService } from "#libs/session";
import { getLoggerMock } from "#mocks/logger";
import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { KoaContextWithOIDC } from "oidc-provider";
import { OidcProviderConfigService } from "./oidc-provider-config.service";
import { OidcProviderGrantIdentityService } from "./oidc-provider-grant-identity.service";

describe("OidcProviderConfigService", () => {
  let service: OidcProviderConfigService;

  const configServiceMock = {
    get: jest.fn(),
  };

  const serviceProviderServiceMock = {
    getById: jest.fn(),
  };

  const loggerServiceMock = getLoggerMock();
  const sessionServiceMock = getSessionServiceMock();
  const grantIdentityServiceMock = {
    save: jest.fn(),
    findFromToken: jest.fn(),
  };

  const oidcProviderRedisAdapterMock = class AdapterMock {};

  const configOidcProviderMock = {
    issuer: "http://foo.bar",
    configuration: {
      adapter: oidcProviderRedisAdapterMock,
      features: {
        devInteractions: { enabled: false },
      },
    },
  };

  const atHashMock = "at_hash Mock value";
  const sessionId = "sessionIdMock value";
  const reqMock = { sessionId };
  const resMock = {};

  const ctxMock = {
    sessionId,
    req: reqMock,
    res: resMock,
    oidc: {
      entities: {
        IdTokenHint: {
          payload: {
            at_hash: atHashMock,
          },
        },
      },
      session: {
        accountId: "test-sub",
      },
    },
  } as unknown as KoaContextWithOIDC;

  const form =
    '<form id="logoutId" method="post" action="https://redirect/me/there"><input type="hidden" name="xsrf" value="123456azerty"/></form>';

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OidcProviderConfigService,
        ConfigService,
        LoggerService,
        SessionService,
        {
          provide: OidcProviderGrantIdentityService,
          useValue: grantIdentityServiceMock,
        },
        {
          provide: SERVICE_PROVIDER_SERVICE_TOKEN,
          useValue: serviceProviderServiceMock,
        },
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .overrideProvider(LoggerService)
      .useValue(loggerServiceMock)
      .overrideProvider(SessionService)
      .useValue(sessionServiceMock)
      .compile();

    service = module.get<OidcProviderConfigService>(OidcProviderConfigService);
    jest.resetAllMocks();

    configServiceMock.get.mockImplementation((module) => {
      switch (module) {
        case "OidcProvider":
          return configOidcProviderMock;
      }
    });
  });

  describe("url()", () => {
    it("should return a relative interaction url with prefix", () => {
      // Given
      const prefix = "/prefix";
      const ctx = {
        oidc: {
          entities: {
            interaction: {
              uid: 123,
            },
          },
        },
      } as unknown as KoaContextWithOIDC;
      const { interaction } = ctx.oidc.entities;

      // When
      const result = service["url"](prefix, ctx, interaction);

      // Then
      expect(result).toEqual("/prefix/interaction/123");
    });
  });

  describe("postLogoutSuccessSource", () => {
    it("should set a body property to koa context", async () => {
      // Given
      const renderMock = jest.fn((_view, _params, callback) =>
        callback(null, "rendered-html"),
      );
      const ctx = {
        res: { render: renderMock },
      } as unknown as KoaContextWithOIDC;

      // When
      await service["postLogoutSuccessSource"](ctx);

      // Then
      expect(renderMock).toHaveBeenCalledOnce();
      expect(ctx).toHaveProperty("body", "rendered-html");
    });
  });

  describe("logoutSource", () => {
    it("should render logout page", () => {
      // When
      service["logoutSource"](ctxMock, form);

      // Then
      expect(ctxMock.body).toBeDefined();
    });
  });

  describe("findAccount", () => {
    const sub = "test-sub";
    const spIdentityMock = {
      sub,
      given_name: "John",
      family_name: "Doe",
    };

    describe("with a token (/token, /userinfo)", () => {
      const tokenMock = { grantId: "grant-id" } as any;

      it("should return the identity stored for the grant of the token", async () => {
        // Given
        grantIdentityServiceMock.findFromToken.mockResolvedValueOnce({
          spIdentity: spIdentityMock,
          sessionId: "session-id",
        });

        // When
        const result = await service.findAccount(ctxMock, sub, tokenMock);

        // Then
        expect(grantIdentityServiceMock.findFromToken).toHaveBeenCalledWith(
          tokenMock,
        );
        expect(result).toEqual({
          accountId: sub,
          claims: expect.any(Function),
        });
        const claims = await result.claims(
          "userinfo",
          "openid given_name family_name",
          {},
          [],
        );
        expect(claims).toEqual(spIdentityMock);
      });

      it("should not load any session", async () => {
        // Given
        grantIdentityServiceMock.findFromToken.mockResolvedValueOnce({
          spIdentity: spIdentityMock,
          sessionId: "session-id",
        });

        // When
        await service.findAccount(ctxMock, sub, tokenMock);

        // Then
        expect(sessionServiceMock.initCache).not.toHaveBeenCalled();
      });

      it("should return undefined when the grant has no identity", async () => {
        // Given
        grantIdentityServiceMock.findFromToken.mockResolvedValueOnce(undefined);

        // When
        const result = await service.findAccount(ctxMock, sub, tokenMock);

        // Then
        expect(result).toBeUndefined();
      });
    });

    describe("without token (/authorize)", () => {
      it("should return the account with the sub only", async () => {
        // When
        const result = await service.findAccount(ctxMock, sub);

        // Then
        expect(grantIdentityServiceMock.findFromToken).not.toHaveBeenCalled();
        expect(sessionServiceMock.initCache).not.toHaveBeenCalled();
        expect(result.accountId).toBe(sub);
        expect(await result.claims("id_token", "openid", {}, [])).toEqual({
          sub,
        });
      });
    });
  });

  describe("renderError", () => {
    it("should set ctx.type to html and render the error template with details", async () => {
      // Given
      const renderReturnMock = "rendered-html";
      const renderMock = jest.fn((_view, _params, callback) =>
        callback(null, renderReturnMock),
      );
      const ctx = {
        res: { render: renderMock },
      } as unknown as KoaContextWithOIDC;

      const params = {
        error: "access_denied",
        error_description: "Not allowed",
      } as unknown as Parameters<OidcProviderConfigService["renderError"]>[1];

      // When
      await service.renderError(ctx, params, new Error("boom"));

      // Then
      expect(ctx).toHaveProperty("type", "html");
      expect(renderMock).toHaveBeenCalledTimes(1);
      expect(renderMock).toHaveBeenCalledWith(
        "error",
        {
          error: {
            code: "oidc-provider-rendered-error:access_denied",
            id: expect.any(String),
            message: "Not allowed",
          },
          exceptionDisplay: {},
        },
        expect.any(Function),
      );
      expect(ctx).toHaveProperty("body", renderReturnMock);
    });
  });
});
