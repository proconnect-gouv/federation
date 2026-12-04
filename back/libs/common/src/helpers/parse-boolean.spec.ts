import { parseBoolean } from "./parse-boolean";

describe("parseBoolean transform", () => {
  it('should return true with input "true"', () => {
    // Given
    const input = "true";
    // When
    const result = parseBoolean(input);
    // Then
    expect(result).toBe(true);
  });
  it('should return false with input "false"', () => {
    // Given
    const input = "false";
    // When
    const result = parseBoolean(input);
    // Then
    expect(result).toBe(false);
  });
  it("should return undefined with input undefined", () => {
    // Given
    const input = undefined;
    // When
    const result = parseBoolean(input);
    // Then
    expect(result).toBeUndefined();
  });
});
