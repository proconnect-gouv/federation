import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { ConfigParser } from "./config-parser";

describe("ConfigParser", () => {
  let reader: ConfigParser;
  let tmpDir: string;

  const prefixMock = "someprefix";
  const separatorMock = "/";

  beforeAll(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "config-parser-"));
    writeFileSync(join(tmpDir, "read.txt"), "file content");
  });

  afterAll(() => {
    rmSync(tmpDir, { force: true, recursive: true });
  });

  beforeEach(() => {
    const config = {
      "someprefix/bar": '{"fizz":"buzz"}',
      "someprefix/baz": "true",
      "someprefix/emptyString": "",
      "someprefix/foo": "bar",
      "someprefix/list": "one,two,three",
      "someprefix/missingFile": join(tmpDir, "missing.txt"),
      "someprefix/off": "false",
      "someprefix/woo": "42",
      "someprefix/zin": join(tmpDir, "read.txt"),
    };
    reader = new ConfigParser(config, prefixMock, separatorMock);
  });

  it("should join namespace and path with an underscore by default", () => {
    // Given
    const defaultSeparatorReader = new ConfigParser(
      { someprefix_foo: "bar" },
      prefixMock,
    );
    // When
    const result = defaultSeparatorReader.string("foo");
    // Then
    expect(result).toBe("bar");
  });

  describe("boolean", () => {
    it("should parse a true string as true", () => {
      // Given
      const path = "baz";
      // When
      const result = reader.boolean(path);
      // Then
      expect(result).toBe(true);
    });

    it("should parse a false string as false", () => {
      // Given
      const path = "off";
      // When
      const result = reader.boolean(path);
      // Then
      expect(result).toBe(false);
    });

    it("should return undefined when variable is not defined", () => {
      // Given
      const path = "doesNotExist";
      // When
      const result = reader.boolean(path);
      // Then
      expect(result).toBe(undefined);
    });
  });

  describe("json", () => {
    it("should parse a JSON object", () => {
      // Given
      const path = "bar";
      // When
      const result = reader.json(path);
      // Then
      expect(result).toEqual({ fizz: "buzz" });
    });

    it("should parse a JSON scalar", () => {
      // Given
      const path = "woo";
      // When
      const result = reader.json(path);
      // Then
      expect(result).toBe(42);
    });

    it("should return undefined when variable is not defined", () => {
      // Given
      const path = "doesNotExist";
      // When
      const result = reader.json(path);
      // Then
      expect(result).toBe(undefined);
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
    it("should return the content of the file at given path", () => {
      // Given
      const path = "zin";
      // When
      const result = reader.file(path);
      // Then
      expect(result).toBe("file content");
    });

    it("should return undefined if file is missing and optional", () => {
      // Given
      const path = "missingFile";
      // When
      const result = reader.file(path, true);
      // Then
      expect(result).toBe(undefined);
    });

    it("should throw an error if file is missing but not optional", () => {
      // Given
      const path = "missingFile";

      expect(
        // When
        () => reader.file(path, false),
        // Then
      ).toThrow(`file at path ${join(tmpDir, "missing.txt")} is missing`);
    });
  });
});
