import { RequestMethod } from "@nestjs/common";
import { exactRoute } from "./exact-route.helper";

describe("exactRoute()", () => {
  it("should return a RouteInfo matching every method on the given path", () => {
    expect(exactRoute("/session/end")).toEqual({
      path: "/session/end",
      method: RequestMethod.ALL,
    });
  });
});
