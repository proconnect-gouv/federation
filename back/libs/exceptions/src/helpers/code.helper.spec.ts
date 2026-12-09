import { addLeadingZeros, generateErrorId, getCode } from "./code.helper";

jest.mock("uuid", () => ({
  v4: jest.fn(() => "mocked-uuid"),
}));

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
  it("should return the correct value for 3 digits code and 1 digits scope", () => {
    // Given
    const scope = 3;
    const code = 421;

    // When
    const result = getCode(scope, code, "");

    // Then
    expect(result).toBe("030421");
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

describe("generateErrorId", () => {
  it("should return a string", () => {
    // When
    const result = generateErrorId();

    // Then
    expect(result).toBe("mocked-uuid");
  });
});
