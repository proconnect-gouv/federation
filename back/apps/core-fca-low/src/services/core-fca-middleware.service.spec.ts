import { ConfigService } from "#libs/config";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import {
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
  let mockSessionService: jest.Mocked<SessionService>;
  const mockLoggerService: jest.Mocked<LoggerService> = getLoggerMock();
  const grantIdentityMock = { findFromLoadedGrant: jest.fn() };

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

  describe("loadSessionInAsyncLocalStorage", () => {
    const mockCtx = { oidc: { entities: { Grant: { jti: "grant-id" } } } };

    beforeEach(() => {
      grantIdentityMock.findFromLoadedGrant.mockReset();
      grantIdentityMock.findFromLoadedGrant.mockResolvedValue({
        spIdentity: { sub: "test-sub" },
        sessionId: "session-id",
      });
    });

    it("should load the session of the login that issued the grant", async () => {
      // When
      const result = await (service as any).loadSessionInAsyncLocalStorage(
        mockCtx,
      );

      // Then
      expect(grantIdentityMock.findFromLoadedGrant).toHaveBeenCalledWith(
        mockCtx,
      );
      expect(mockSessionService.initCache).toHaveBeenCalledWith("session-id");
      expect(result).toEqual({ isSessionLoaded: true });
    });

    it("should not load any session when the grant has no identity", async () => {
      // Given
      grantIdentityMock.findFromLoadedGrant.mockResolvedValueOnce(undefined);

      // When
      const result = await (service as any).loadSessionInAsyncLocalStorage(
        mockCtx,
      );

      // Then
      expect(mockSessionService.initCache).not.toHaveBeenCalled();
      expect(result).toEqual({ isSessionLoaded: false });
    });

    it("should report the session as not loaded when it has expired", async () => {
      // Given
      mockSessionService.initCache.mockRejectedValueOnce(
        new SessionNotFoundException(),
      );

      // When
      const result = await (service as any).loadSessionInAsyncLocalStorage(
        mockCtx,
      );

      // Then
      expect(result).toEqual({ isSessionLoaded: false });
    });

    it("should rethrow the other errors when loading the session", async () => {
      // Given
      const error = new Error("redis unavailable");
      mockSessionService.initCache.mockRejectedValueOnce(error);

      // When / Then
      await expect(
        (service as any).loadSessionInAsyncLocalStorage(mockCtx),
      ).rejects.toBe(error);
    });
  });
});
