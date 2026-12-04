import { renderFile } from "ejs";
import { readFile } from "fs/promises";
import glob from "glob";
import { format } from "prettier";
import { MarkdownGenerator } from "./markdown-generator";
import { Runner } from "./runner";

const mockedFormat = jest.mocked(format);

jest.mock("ejs");
jest.mock("fs/promises");
jest.mock("glob");
jest.mock("prettier", () => ({
  format: jest.fn().mockResolvedValue(""),
}));
jest.mock("./markdown-generator");

describe("Runner", () => {
  console.log = jest.fn();

  const FILE_SEARCH_PATTERN = "apps/*/src/config/*.ts";

  beforeEach(() => {
    jest.resetAllMocks();
    jest.restoreAllMocks();
  });

  describe("run", () => {
    const pathsMock = Symbol("paths") as any;
    const configsMock = Symbol("configs") as any;
    const envMapMock = Symbol("envMap") as any;
    const markdownMock = Symbol("markdown") as any;
    const renderedFileMock = Symbol("renderedFile") as any;

    beforeEach(() => {
      mockedFormat.mockResolvedValue("");
      jest.spyOn(Runner, "getConfigFilesPath").mockReturnValue(pathsMock);
      jest.spyOn(Runner, "loadConfigs").mockReturnValue(configsMock);
      jest.spyOn(Runner, "buildEnvMap").mockReturnValue(envMapMock);
      jest.mocked(MarkdownGenerator.generate).mockReturnValue(markdownMock);
      jest.spyOn(Runner, "renderFile").mockReturnValue(renderedFileMock);
    });

    it("should retrieves the config files path", async () => {
      // When
      await Runner.run();

      // Then
      expect(Runner.getConfigFilesPath).toHaveBeenCalledTimes(1);
      expect(Runner.getConfigFilesPath).toHaveBeenCalledWith();
    });
  });

  describe("getConfigFilesPath", () => {
    const pathsMock = Symbol("paths") as any;

    it("should find all path using globs", () => {
      // Given
      jest.mocked(glob.sync).mockReturnValue(pathsMock);

      // When
      Runner.getConfigFilesPath();

      // Then
      expect(glob.sync).toHaveBeenCalledTimes(1);
      expect(glob.sync).toHaveBeenCalledWith(FILE_SEARCH_PATTERN);
    });
  });
  describe("loadConfigs", () => {
    const pathsMock = ["path1", "path2"];
    const filesContentMock = ["content1", "content2"];

    beforeEach(() => {
      jest
        .mocked(readFile)
        .mockResolvedValueOnce(filesContentMock[0])
        .mockResolvedValueOnce(filesContentMock[1]);
    });

    it("read all files in paths", async () => {
      // When
      await Runner.loadConfigs(pathsMock);

      // Then
      expect(readFile).toHaveBeenCalledTimes(2);
      expect(readFile).toHaveBeenNthCalledWith(1, pathsMock[0], "utf-8");
      expect(readFile).toHaveBeenNthCalledWith(2, pathsMock[1], "utf-8");
    });
  });
  describe("buildEnvMap", () => {
    it("should reduce the files using fileReducer", () => {
      // Given
      const filesMock = {
        reduce: jest.fn(),
      } as any;

      // When
      Runner.buildEnvMap(filesMock);

      // Then
      expect(filesMock.reduce).toHaveBeenCalledTimes(1);
      expect(filesMock.reduce).toHaveBeenCalledWith(Runner.filesReducer, {});
    });
  });

  describe("filesReducer", () => {
    const filesMock = [
      {
        path: "path1/instance1/src/config/file1.ts",
        file: "const env = new ConfigParser(process.env, 'Toto');\nissuer: `https://${process.env.FQDN}${env.string('PREFIX')}`",
      },
      {
        path: "path1/instance1/src/config/file2.ts",
        file: "const env = new ConfigParser(process.env, 'Lolo');\nprefix: env.json('FOO_BAR_BU'),",
      },
    ] as any;

    it("should add all env variables to the map", () => {
      const envMapMock = {};
      // This is the format in environment variables

      const expected = { instance1: { FQDN: "string", Toto_PREFIX: "string" } };

      // When
      const result = Runner.filesReducer(envMapMock, filesMock[0]);

      // Then
      expect(result).toStrictEqual(expected);
    });

    it("should not overwrite an existing instance", () => {
      // Given
      const envMapMock = {
        // This is the format in environment variables

        instance1: { FQDN: "string", Toto_PREFIX: "string" },
      };
      const expected = {
        instance1: {
          FQDN: "string",
          // This is the format in environment variables

          Lolo_FOO_BAR_BU: "json",
          // This is the format in environment variables

          Toto_PREFIX: "string",
        },
      };

      // When
      const result = Runner.filesReducer(envMapMock, filesMock[1]);

      // Then
      expect(result).toStrictEqual(expected);
    });
  });

  describe("renderFile", () => {
    const fileMock = "fileMock";
    const dataMock = Symbol("envMap") as any;

    it("should render the file", async () => {
      // When
      await Runner.renderFile(fileMock, dataMock);

      // Then
      expect(renderFile).toHaveBeenCalledTimes(1);
      expect(renderFile).toHaveBeenCalledWith(fileMock, dataMock);
    });
  });
});
