import { getSessionServiceMock } from "#mocks/session";
import { Test, TestingModule } from "@nestjs/testing";
import { Request, Response } from "express";
import { SessionService } from "../services";
import { SessionMiddleware } from "./session.middleware";

describe("SessionMiddleware", () => {
  let middleware: SessionMiddleware;

  const sessionServiceMock = getSessionServiceMock();

  const reqMock = {} as Request;

  const resMock = {} as Response;

  const nextMock = jest.fn();

  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [SessionMiddleware, SessionService],
    })
      .overrideProvider(SessionService)
      .useValue(sessionServiceMock)
      .compile();

    middleware = module.get<SessionMiddleware>(SessionMiddleware);
  });

  describe("handleSession()", () => {
    beforeEach(() => {
      sessionServiceMock.getSessionIdFromCookie.mockReturnValue("sessionId");
    });

    it("should call session.getSessionIdFromCookie()", async () => {
      // When
      await middleware["handleSession"](reqMock, resMock);

      // Then
      expect(sessionServiceMock.getSessionIdFromCookie).toHaveBeenCalledTimes(
        1,
      );
      expect(sessionServiceMock.getSessionIdFromCookie).toHaveBeenCalledWith(
        reqMock,
      );
    });

    it("should call session.initCache() if sessionId from cookie is truthy", async () => {
      // Given
      const getSessionIdFromCookieResult = Symbol("sessionId");
      sessionServiceMock.getSessionIdFromCookie.mockReturnValue(
        getSessionIdFromCookieResult,
      );

      // When
      await middleware["handleSession"](reqMock, resMock);

      // Then
      expect(sessionServiceMock.initCache).toHaveBeenCalledTimes(1);
      expect(sessionServiceMock.initCache).toHaveBeenCalledWith(
        getSessionIdFromCookieResult,
      );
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

    it("should return the result of call to session.init() if session is not valid", async () => {
      // Given
      const errorMock = new Error("initCache error");
      sessionServiceMock.initCache.mockRejectedValue(errorMock);
      const initResult = Symbol("init");
      sessionServiceMock.init.mockReturnValue(initResult);

      // When
      const result = await middleware["handleSession"](reqMock, resMock);

      // Then
      expect(result).toEqual(initResult);
    });

    it("should NOT call session.init() if session is valid", async () => {
      // Given
      sessionServiceMock.initCache.mockReturnValue(true);

      // When
      await middleware["handleSession"](reqMock, resMock);

      // Then
      expect(sessionServiceMock.init).not.toHaveBeenCalled();
    });
  });
});
