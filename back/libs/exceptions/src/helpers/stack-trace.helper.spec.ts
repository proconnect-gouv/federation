import { getStackTraceArray } from "./stack-trace.helper";

describe("getStackTraceArray()", () => {
  it("should return empty array if not stack is present in error object", () => {
    // Given
    const errorMock = {};
    // When
    const result = getStackTraceArray(errorMock);
    // Then
    expect(result).toEqual([]);
  });

  it("should work seamlessly if original original error is provided but does not have a stack", () => {
    // Given
    const stackMok = ["A1", "A2"];
    const errorMock = {
      stack: stackMok.join("\n"),
      originalError: {},
    };
    // When
    const result = getStackTraceArray(errorMock);
    // Then
    expect(result).toEqual(stackMok);
  });
});
