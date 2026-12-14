import { ConfigService } from "#libs/config";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import {
  OidcCtx,
  OidcProviderGrantIdentityService,
  OidcProviderService,
} from "#libs/oidc-provider";
import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import { SessionNotFoundException, SessionService } from "#libs/session";
import { getLoggerMock } from "#mocks/logger";
import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { CoreFcaMiddlewareService } from "./core-fca-middleware.service";

describe("CoreFcaMiddlewareService", () => {
  let service: CoreFcaMiddlewareService;
  let mockConfigService: jest.Mocked<ConfigService>;
  let mockSessionService: jest.Mocked<SessionService>;
  const mockLoggerService: jest.Mocked<LoggerService> = getLoggerMock();
  const grantIdentityMock = { save: jest.fn(), find: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CoreFcaMiddlewareService,
        { provide: LoggerService, useValue: mockLoggerService },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        {
          provide: OidcProviderService,
          useValue: { registerMiddleware: jest.fn(), clearCookies: jest.fn() },
        },
        { provide: SessionService, useValue: getSessionServiceMock() },
        { provide: ServiceProviderAdapterMongoService, useValue: jest.fn() },
        { provide: IdentityProviderAdapterMongoService, useValue: jest.fn() },
        {
          provide: OidcProviderGrantIdentityService,
          useValue: grantIdentityMock,
        },
      ],
    }).compile();

    service = module.get<CoreFcaMiddlewareService>(CoreFcaMiddlewareService);
    mockConfigService = module.get<ConfigService>(
      ConfigService,
    ) as jest.Mocked<ConfigService>;
    mockSessionService = module.get<SessionService>(
      SessionService,
    ) as jest.Mocked<SessionService>;
  });

  it("should render the error page and rethrow the error in koaHtmlErrorFormatterMiddlewareFactory", async () => {
    const error = new Error("Test Error");
    const mockCtx = {
      oidc: {},
      req: {},
      res: {
        render: jest.fn((_view, _params, callback) =>
          callback(null, "<html>error page</html>"),
        ),
      },
    };
    const formatter = (service as any).koaHtmlErrorFormatterMiddlewareFactory(
      jest.fn().mockRejectedValue(error),
    );

    await expect(formatter(mockCtx)).rejects.toBe(error);

    expect(mockCtx.res.render).toHaveBeenCalledWith(
      "error",
      {
        error: { code: "koa_html_error_formater", id: expect.any(String) },
        exceptionDisplay: {},
      },
      expect.any(Function),
    );
    expect(mockCtx).toMatchObject({
      body: "<html>error page</html>",
      type: "html",
    });
  });

  it("should log warning for unsupported methods and override prompt in overrideAuthorizePrompt", () => {
    mockConfigService.get.mockReturnValue({
      forcedPrompt: ["login", "consent"],
    });

    const unsupportedCtx = {
      method: "PUT",
      req: { body: {} },
      query: {},
    } as any as OidcCtx;
    (service as any).overrideAuthorizePrompt(unsupportedCtx);
    expect(unsupportedCtx.req.body.prompt).toBeUndefined();
    expect(unsupportedCtx.query.prompt).toBeUndefined();
  });

  describe("loadSessionInAsyncLocalStorage", () => {
    const mockCtx = {
      oidc: {
        entities: {
          Account: { accountId: "test-sub" },
          Grant: { jti: "grant-id" },
        },
      },
    };

    beforeEach(() => {
      grantIdentityMock.find.mockReset();
    });

    it("should return { isSessionLoaded: false } if the grant has no identity", async () => {
      grantIdentityMock.find.mockResolvedValueOnce(undefined);

      const { isSessionLoaded } = await (
        service as any
      ).loadSessionInAsyncLocalStorage(mockCtx);

      expect(mockSessionService.initCache).not.toHaveBeenCalled();
      expect(isSessionLoaded).toBeFalse();
    });

    it("should return { isSessionLoaded: false } if the session has expired", async () => {
      grantIdentityMock.find.mockResolvedValueOnce({
        spIdentity: { sub: "test-sub" },
        sessionId: "session-id",
      });
      mockSessionService.initCache.mockRejectedValueOnce(
        new SessionNotFoundException(),
      );

      const { isSessionLoaded } = await (
        service as any
      ).loadSessionInAsyncLocalStorage(mockCtx);

      expect(isSessionLoaded).toBeFalse();
    });

    it("should rethrow the other errors when loading the session", async () => {
      grantIdentityMock.find.mockResolvedValueOnce({
        spIdentity: { sub: "test-sub" },
        sessionId: "session-id",
      });
      const error = new Error("redis unavailable");
      mockSessionService.initCache.mockRejectedValueOnce(error);

      await expect(
        (service as any).loadSessionInAsyncLocalStorage(mockCtx),
      ).rejects.toBe(error);
    });
  });
});
