import { getCauseChain } from "./cause.helper";

describe("getCauseChain", () => {
  it("should return single cause", () => {
    const cause = new TypeError("root cause");
    const error = new Error("test", { cause });
    expect(getCauseChain(error)).toEqual([
      {
        message: "root cause",
        stack: cause.stack?.split("\n"),
        type: "TypeError",
      },
    ]);
  });
});
