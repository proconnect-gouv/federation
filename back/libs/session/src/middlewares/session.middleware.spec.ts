import { ConfigService } from "#libs/config";
import { getConfigMock } from "#mocks/config";
import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { Request, Response } from "express";
import { SessionConfig } from "../dto";
import { SessionService } from "../services";
import { SessionMiddleware } from "./session.middleware";

describe("SessionMiddleware", () => {
  let middleware: SessionMiddleware;

  const configServiceMock = getConfigMock();
  const sessionServiceMock = getSessionServiceMock();

  const configMock: Partial<SessionConfig> = {
    slidingExpiration: true,
  };

  const reqMock = {} as Request;

  const resMock = {} as Response;

  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [SessionMiddleware, ConfigService, SessionService],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .overrideProvider(SessionService)
      .useValue(sessionServiceMock)
      .compile();

    middleware = module.get<SessionMiddleware>(SessionMiddleware);

    configServiceMock.get.mockReturnValue(configMock);
  });

  describe("handleSession()", () => {
    beforeEach(() => {
      sessionServiceMock.getSessionIdFromCookie.mockReturnValue("sessionId");
    });

    it("should call session.init() if initCache fails", async () => {
      // Given
      const errorMock = new Error("initCache error");
      sessionServiceMock.initCache.mockRejectedValue(errorMock);

      // When
      await middleware["handleSession"](reqMock, resMock);

      // Then
      expect(sessionServiceMock.init).toHaveBeenCalledTimes(1);
      expect(sessionServiceMock.init).toHaveBeenCalledWith(resMock);
    });

    it("should call session.refresh() if session is valid and slidingExpiration is true", async () => {
      // Given
      sessionServiceMock.initCache.mockReturnValueOnce(true);

      // When
      await middleware["handleSession"](reqMock, resMock);

      // Then
      expect(sessionServiceMock.refresh).toHaveBeenCalledTimes(1);
      expect(sessionServiceMock.refresh).toHaveBeenCalledWith(reqMock, resMock);
    });
  });
});
