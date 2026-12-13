import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { getConfigMock } from "#mocks/config";
import { getLoggerMock } from "#mocks/logger";
import { getSessionServiceMock } from "#mocks/session";
import { ExecutionContext } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { Request } from "express";
import { SessionService } from "../services";
import { SessionCommitInterceptor } from "./session-commit.interceptor";

describe("SessionCommitInterceptor", () => {
  let interceptor: SessionCommitInterceptor;

  const reqMock = {
    route: {
      path: "/prefix/some/route",
    },
    sessionId: "sessionIdValue",
  };

  const httpContextMock = {
    getRequest: jest.fn(),
  };

  const contextMock = {
    switchToHttp: () => httpContextMock,
  } as unknown as ExecutionContext;

  const nextMock = {
    handle: jest.fn(),
  };

  const handleResult = {
    pipe: jest.fn(),
  };

  const sessionServiceMock = getSessionServiceMock();
  const configServiceMock = getConfigMock();
  const loggerMock = getLoggerMock();

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionCommitInterceptor,
        SessionService,
        ConfigService,
        LoggerService,
      ],
    })
      .overrideProvider(SessionService)
      .useValue(sessionServiceMock)
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .compile();

    interceptor = module.get<SessionCommitInterceptor>(
      SessionCommitInterceptor,
    );

    httpContextMock.getRequest.mockReturnValue(reqMock);

    nextMock.handle.mockReturnValue(handleResult);
  });

  describe("commit", () => {
    const routes = ["/some/route", "/some/other/route"];

    beforeEach(() => {
      interceptor["getRoutePaths"] = jest.fn().mockReturnValue(routes);
      configServiceMock.get
        .mockReturnValueOnce({
          urlPrefix: "/prefix",
        })
        .mockReturnValueOnce({
          excludedRoutes: [],
        });
    });

    it("should catch and log error on commit ", async () => {
      // Given
      const error = new Error("commit error");
      sessionServiceMock.commit.mockRejectedValueOnce(error);

      // When
      await interceptor["commit"](reqMock as unknown as Request);

      // Then
      expect(loggerMock.info).toHaveBeenCalledWith(
        "Could not commit session from interceptor",
      );
    });
  });
});
