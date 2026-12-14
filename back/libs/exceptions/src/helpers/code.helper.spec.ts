import { addLeadingZeros, getCode } from "./code.helper";

describe("getCode", () => {
  it("should return the correct value for 1 digit code and 1 digit scope", () => {
    // Given
    const scope = 1;
    const code = 2;

    // When
    const result = getCode(scope, code);

    // Then
    expect(result).toBe("Y010002");
  });
});

describe("addLeadingZeros", () => {
  it("should return the input as is if it is a string", () => {
    // Given
    const value = "a string";
    const length = 4;

    // When
    const result = addLeadingZeros(value, length);

    // Then
    expect(result).toBe("a string");
  });
});
