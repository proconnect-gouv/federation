import { NestJsDependencyInjectionWrapper } from "#libs/common";
import { ExecutionContext } from "@nestjs/common";
import { UserSession } from "../dto";
import { InvalidSessionException } from "../exceptions";
import { UserSessionDecoratorFactory } from "./user-session.decorator";

describe("UserSessionDecoratorFactory", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should reject with the given exception when the session data is invalid", async () => {
    jest.spyOn(NestJsDependencyInjectionWrapper, "get").mockReturnValue({
      clear: jest.fn(),
      commit: jest.fn(),
      destroy: jest.fn(),
      duplicate: jest.fn(),
      get: () => ({ browsingSessionId: "not-a-uuid" }),
      set: jest.fn(),
    });
    const ctx = {
      switchToHttp: () => ({ getResponse: () => ({}) }),
    } as unknown as ExecutionContext;

    await expect(
      UserSessionDecoratorFactory(
        { exception: InvalidSessionException, userSessionDto: UserSession },
        ctx,
      ),
    ).rejects.toThrow(InvalidSessionException);
  });
});
