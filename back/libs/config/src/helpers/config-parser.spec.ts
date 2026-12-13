import { parseBoolean, parseJsonProperty } from "#libs/common";
import { existsSync, readFileSync } from "fs";
import { ConfigParser } from "./config-parser";

jest.mock("fs", () => ({
  readFileSync: jest.fn(),
  existsSync: jest.fn(),
}));

jest.mock("#libs/common", () => ({
  parseBoolean: jest.fn(),
  parseJsonProperty: jest.fn(),
}));

describe("ConfigParser", () => {
  let reader: ConfigParser;

  const configMock = {
    "someprefix/foo": "bar",
    "someprefix/bar": '{"fizz":"buzz"}',
    "someprefix/baz": "true",
    "someprefix/list": "one,two,three",
    "someprefix/emptyString": "",
    "someprefix/woo": "42",
    "someprefix/zin": "/some/path/to/read.txt",
  };
  const prefixMock = "someprefix";
  const separatorMock = "/";

  const parseBooleanMock = jest.mocked(parseBoolean);
  const parseJsonPropertyMock = jest.mocked(parseJsonProperty);
  const readFileSyncMock = jest.mocked(readFileSync);
  const existsSyncMock = jest.mocked(existsSync);

  beforeEach(() => {
    reader = new ConfigParser(configMock, prefixMock, separatorMock);

    jest.resetAllMocks();

    parseBooleanMock.mockReturnValue(true);
    parseJsonPropertyMock.mockReturnValue({ fizz: "baz" });
  });

  describe("boolean", () => {
    it("should execute parseBoolean with given value", () => {
      // Given
      const path = "baz";
      // When
      reader.boolean(path);
      // Then
      expect(parseBooleanMock).toHaveBeenCalledTimes(1);
      expect(parseBooleanMock).toHaveBeenCalledWith(
        configMock["someprefix/baz"],
      );
    });

    it("should return result from parseBoolean", () => {
      // Given
      const path = "baz";
      const parseBooleanMockReturnValue = Symbol("true");
      parseBooleanMock.mockReturnValue(
        parseBooleanMockReturnValue as unknown as boolean,
      );
      // When
      const result = reader.boolean(path);
      // Then
      expect(result).toBe(parseBooleanMockReturnValue);
    });
  });

  describe("json", () => {
    it("should execute parseJsonProperty with given value", () => {
      // Given
      const path = "baz";
      // When
      reader.json(path);
      // Then
      expect(parseJsonPropertyMock).toHaveBeenCalledTimes(1);
      expect(parseJsonPropertyMock).toHaveBeenCalledWith(
        configMock,
        "someprefix/baz",
      );
    });

    it("should return result from parseJsonProperty", () => {
      // Given
      const path = "baz";
      const parseJsonPropertyMockReturnValue = Symbol("someobject");
      parseJsonPropertyMock.mockReturnValue(
        parseJsonPropertyMockReturnValue as unknown as object,
      );
      // When
      const result = reader.json(path);
      // Then
      expect(result).toBe(parseJsonPropertyMockReturnValue);
    });
  });

  describe("string", () => {
    it("should return simple variable", () => {
      // Given
      const path = "foo";
      // When
      const result = reader.string(path);
      // Then
      expect(result).toBe("bar");
    });

    it("should return simple variable even if undefinedIfEmpty is true", () => {
      // Given
      const path = "foo";
      // When
      const result = reader.string(path, true);
      // Then
      expect(result).toBe("bar");
    });

    it("should return empty string if undefinedIfEmpty is false", () => {
      // Given
      const path = "emptyString";
      // When
      const result = reader.string(path, false);
      // Then
      expect(result).toBe("");
    });

    it("should return undefined if undefinedIfEmpty is true", () => {
      // Given
      const path = "emptyString";
      // When
      const result = reader.string(path, true);
      // Then
      expect(result).toBe(undefined);
    });
  });

  describe("stringArray", () => {
    it("should return array of strings split by comma", () => {
      // Given
      const path = "list";
      // When
      const result = reader.stringArray(path);
      // Then
      expect(result).toEqual(["one", "two", "three"]);
    });

    it("should return empty array when value is empty and undefinedIfEmpty is true", () => {
      // Given
      const path = "emptyString";
      // When
      const result = reader.stringArray(path);
      // Then
      expect(result).toEqual([]);
    });

    it("should return empty array when variable is not defined", () => {
      // Given
      const path = "doesNotExist";
      // When
      const result = reader.stringArray(path);
      // Then
      expect(result).toEqual([]);
    });
  });

  describe("number", () => {
    it("should return a number", () => {
      // Given
      const path = "woo";
      // When
      const result = reader.number(path);
      // Then
      expect(typeof result).toBe("number");
      expect(result).toBe(42);
    });
    it("should return undefined", () => {
      // Given
      const path = "emptyString";
      // When
      const result = reader.number(path, true);
      // Then
      expect(result).toBe(undefined);
    });
  });

  describe("file", () => {
    const fileContentMock = "fileContentMockValue";
    beforeEach(() => {
      readFileSyncMock.mockReturnValue(fileContentMock);
    });
    it("should call readfilesync with given path", () => {
      // Given
      const path = "zin";
      existsSyncMock.mockReturnValueOnce(true);
      // When
      const result = reader.file(path);
      // Then
      expect(existsSyncMock).toHaveBeenCalledTimes(1);
      expect(existsSyncMock).toHaveBeenCalledWith("/some/path/to/read.txt");
      expect(readFileSyncMock).toHaveBeenCalledTimes(1);
      expect(readFileSyncMock).toHaveBeenCalledWith(
        "/some/path/to/read.txt",
        "utf-8",
      );
      expect(result).toBe(fileContentMock);
    });
    it("should return result null if file is missing and optional", () => {
      // Given
      const path = "zin";
      existsSyncMock.mockReturnValueOnce(false);
      // When
      const result = reader.file(path, true);
      // Then
      expect(result).toBe(undefined);
    });

    it("should throw an error if file is missing but not optional", () => {
      // Given
      const path = "zin";
      existsSyncMock.mockReturnValueOnce(false);

      expect(
        // When
        () => reader.file(path, false),
        // Then
      ).toThrow("file at path /some/path/to/read.txt is missing");
    });
  });
});
