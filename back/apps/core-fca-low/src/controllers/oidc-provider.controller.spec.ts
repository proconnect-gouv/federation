import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { OidcClientService } from "#libs/oidc-client";
import { OidcProviderService } from "#libs/oidc-provider/oidc-provider.service";
import { getLoggerMock } from "#mocks/logger";
import { Test, TestingModule } from "@nestjs/testing";
import { AuthorizeParamsDto } from "../dto";
import { OidcProviderController } from "./oidc-provider.controller";

jest.mock("class-validator", () => ({
  ...jest.requireActual("class-validator"),
  validate: jest.fn(),
}));

describe("OidcProviderController", () => {
  let controller: OidcProviderController;
  let configService: { get: jest.Mock };
  let oidcProviderService: { getCallback: jest.Mock };
  let oidcClientService: OidcClientService;
  let handler: jest.Mock;
  let loggerMock: ReturnType<typeof getLoggerMock>;

  const urlPrefix = "/prefix";
  const buildReqRes = (path = "/authorize") => {
    const originalUrl = `${urlPrefix}${path}`;
    const req: any = { originalUrl, query: {} };
    const res: any = { redirect: jest.fn() };
    return { req, res };
  };

  beforeEach(async () => {
    handler = jest.fn().mockReturnValue("handler-result");
    oidcProviderService = {
      getCallback: jest.fn().mockReturnValue(handler),
    };
    oidcClientService = {
      getEndSessionUrl: jest.fn(),
    } as unknown as OidcClientService;

    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === "App") {
          return { urlPrefix } as any;
        }
        return undefined;
      }),
    };

    loggerMock = getLoggerMock();

    const app: TestingModule = await Test.createTestingModule({
      controllers: [OidcProviderController],
      providers: [
        { provide: ConfigService, useValue: configService },
        { provide: LoggerService, useValue: loggerMock },
        { provide: OidcClientService, useValue: oidcClientService },
        { provide: OidcProviderService, useValue: oidcProviderService },
      ],
    }).compile();

    controller = app.get<OidcProviderController>(OidcProviderController);
    jest.resetAllMocks();
    // Reconfigure mocks after reset
    handler = jest.fn().mockReturnValue("handler-result");
    oidcProviderService.getCallback.mockReturnValue(handler);
    configService.get.mockImplementation((key: string) =>
      key === "App" ? ({ urlPrefix } as any) : undefined,
    );
  });

  const expectCommonBehavior = (req: any, res: any, result: any) => {
    expect(oidcProviderService.getCallback).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(req, res);
    expect(result).toBe("handler-result");
  };

  describe("postAuthorize()", () => {
    it("should rewrite url and call provider callback", () => {
      const { req, res } = buildReqRes("/authorize");
      const body = {} as AuthorizeParamsDto;

      const result = controller.postAuthorize(req, res, body as any);

      expect(req.url).toBe("/authorize");
      expectCommonBehavior(req, res, result);
    });
  });

  describe("postUserInfo()", () => {
    it("should rewrite url and call provider callback", () => {
      const { req, res } = buildReqRes("/userinfo");

      const result = controller.postUserInfo(req, res);

      expect(req.url).toBe("/userinfo");
      expectCommonBehavior(req, res, result);
    });
  });

  describe("getEndSessionSuccess()", () => {
    it("should rewrite url and call provider callback", () => {
      const { req, res } = buildReqRes("/session/end/success");

      const result = controller.getEndSessionSuccess(req, res);

      expect(req.url).toBe("/session/end/success");
      expectCommonBehavior(req, res, result);
    });
  });

  describe("getJwks()", () => {
    it("should rewrite url and call provider callback", () => {
      const { req, res } = buildReqRes("/jwks");

      const result = controller.getJwks(req, res);

      expect(req.url).toBe("/jwks");
      expectCommonBehavior(req, res, result);
    });
  });
});
