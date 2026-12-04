import ejs from "ejs";
import fs from "fs";
import glob from "glob";
import { format } from "prettier";
import { BaseException } from "../../exceptions";
import { ExceptionClass } from "../../types";
import MarkdownGenerator from "./markdown-generator";
import Runner from "./runner";

const mockedFormat = jest.mocked(format);

jest.mock("fs");
jest.mock("console");
jest.mock("ejs");
jest.mock("prettier", () => ({
  format: jest.fn().mockResolvedValue(""),
}));
jest.mock("./markdown-generator");

describe("Runner", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.restoreAllMocks();
  });

  const path = "/my/file/is/here.exception.ts";
  describe("extractException", () => {
    it("should return undefined if no exception is found in module", () => {
      // Given
      const MockAbstractFunction = jest.fn();
      const module = {
        MockAbstractFunction,
      } as unknown as ExceptionClass;
      // When
      const result = Runner.extractException({ path, module });
      // Then
      expect(result).not.toBeDefined();
    });
  });

  describe("hasValidString", () => {
    it("should return true if param is a valid string", () => {
      // Given
      const paramMock = "foo bar";

      // When
      const result = Runner.hasValidString(paramMock);

      // Then
      expect(result).toStrictEqual(true);
    });
  });

  describe("inflateException", () => {
    it("should return null if Exception has invalid scope and/or code", () => {
      // Given
      const expected = null;
      // When
      class MockException extends BaseException {}
      const result = Runner.inflateException({
        path,
        Exception: MockException,
      });
      // Then
      expect(result).toStrictEqual(expected);
    });
  });

  describe("renderFile", () => {
    // Given
    const file = "none.file";
    const dataMock = [];
    const renderFileResult = [Symbol("renderFileResult")];

    const renderFileMockErrorImplementation = (
      _a: string,
      _b: unknown,
      callback,
    ) => callback("error");

    const renderFileMockSuccesImplementation = (
      _a: string,
      _b: unknown,
      callback,
    ) => callback(null, renderFileResult);

    it("should reject the promise caused by invalid params", async () => {
      // Given
      jest
        .spyOn(ejs, "renderFile")
        .mockImplementationOnce(renderFileMockErrorImplementation);
      // Then
      await expect(Runner.renderFile(file, dataMock)).rejects.toEqual("error");
    });
    it("should return result from ejs renderFile", async () => {
      // Given
      jest
        .spyOn(ejs, "renderFile")
        .mockImplementationOnce(renderFileMockSuccesImplementation);
      // When
      const result = await Runner.renderFile(file, dataMock);
      // Then
      expect(result).toEqual(renderFileResult);
    });
  });

  describe("loadExceptions", () => {
    it("should return an array of instances of ExceptionDocumentationInterface", async () => {
      // Given
      const paths = [
        "libs/exceptions/src/cli/export-exceptions/fixtures/module.exception.fixture",
        "libs/exceptions/src/cli/export-exceptions/fixtures/module-2.exception.fixture",
      ];

      // When
      const result = await Runner.loadExceptions(paths);
      // Then
      expect(result).toStrictEqual([
        {
          scope: 1,
          code: 2,
          http_status_code: 500,
          errorCode: "010002",
          exception: "ImportFixture",
          path: paths[0],
          error: "error",
          error_description: "error description",
        },
        {
          scope: 2,
          code: 2,
          http_status_code: 500,
          errorCode: "020002",
          exception: "ImportFixture2",
          path: paths[1],
          error: "error",
          error_description: "error description",
        },
      ]);
    });
  });

  describe("getExceptionsFilesPath", () => {
    it("should call return glob.sync result", () => {
      // Given
      jest
        .spyOn(glob, "sync")
        .mockReturnValue(["/my/file/is/here.exception.ts"]);
      const pattern = "/**/*.exception.ts";
      // When
      const result = Runner.getExceptionsFilesPath(["/"], pattern);
      // Then

      expect(result).toEqual(["/my/file/is/here.exception.ts"]);
    });
  });

  describe("run", () => {
    // Given
    const getExceptionsFilesPathResult = [];
    const loadExceptionsResult = [{ scope: 2 }, { scope: 4 }, { scope: 6 }];
    const markdownGenerateResult = [];
    const renderFileResult = "";
    const generatorSpy = jest.spyOn(MarkdownGenerator, "generate");

    beforeEach(() => {
      generatorSpy.mockImplementation(() => markdownGenerateResult);
      mockedFormat.mockResolvedValue(renderFileResult);
      jest.spyOn(fs, "writeFileSync").mockImplementation(() => {});
      jest.spyOn(console, "log").mockImplementation(() => {});

      Runner.renderFile = jest.fn().mockResolvedValue(renderFileResult);
      Runner.loadExceptions = jest.fn().mockResolvedValue(loadExceptionsResult);
      Runner.getExceptionsFilesPath = jest
        .fn()
        .mockImplementation(() => getExceptionsFilesPathResult);
    });

    it("should call loadExceptions with getExceptionsFilesPath result", async () => {
      // When
      await Runner.run();
      // Then
      expect(Runner.loadExceptions).toHaveBeenCalledTimes(1);
      expect(Runner.loadExceptions).toHaveBeenCalledWith(
        getExceptionsFilesPathResult,
      );
    });
  });
});
