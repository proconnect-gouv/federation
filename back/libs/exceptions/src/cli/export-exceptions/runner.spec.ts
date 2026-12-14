import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import Runner from "./runner";

describe("Runner", () => {
  describe("hasValidString", () => {
    it("should return true if param is a valid string", () => {
      // Given
      const paramMock = "foo bar";

      // When
      const result = Runner.hasValidString(paramMock);

      // Then
      expect(result).toStrictEqual(true);
    });

    it("should return false if param is a null", () => {
      // Given
      const paramMock = null;

      // When
      const result = Runner.hasValidString(paramMock);

      // Then
      expect(result).toStrictEqual(false);
    });

    it("should return false if param is undefined", () => {
      // Given
      const paramMock = undefined;

      // When
      const result = Runner.hasValidString(paramMock);

      // Then
      expect(result).toStrictEqual(false);
    });

    it("should return false if param is an emtpy string", () => {
      // Given
      const paramMock = " ";

      // When
      const result = Runner.hasValidString(paramMock);

      // Then
      expect(result).toStrictEqual(false);
    });
  });

  describe("renderFile", () => {
    it("should reject when the template file does not exist", async () => {
      await expect(
        Runner.renderFile(join(__dirname, "view/missing.ejs"), {}),
      ).rejects.toMatchObject({ code: "ENOENT" });
    });
  });

  describe("run", () => {
    const initialCwd = process.cwd();
    let workdir: string;

    beforeEach(() => {
      workdir = mkdtempSync(join(tmpdir(), "export-exceptions-"));
      mkdirSync(join(workdir, "_doc"));
      process.chdir(workdir);
      jest.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(() => {
      jest.restoreAllMocks();
      process.chdir(initialCwd);
      rmSync(workdir, { recursive: true });
    });

    const writeExceptionModule = (path: string, source: string) => {
      const baseException = join(__dirname, "../../exceptions/base.exception");
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(
        path,
        `import { BaseException } from ${JSON.stringify(baseException)};\n${source}`,
      );
    };

    it("should document the valid exceptions of libs and apps in _doc/erreurs.md", async () => {
      // Given
      writeExceptionModule(
        "libs/alpha/alpha-late.exception.ts",
        `export const ALPHA_HINT = "exported before the exception";
export class AlphaLateException extends BaseException {
  public code = 2;
  public error = "alpha_late";
  public error_description = "alpha failed late";
  public http_status_code = 400;
  public scope = 1;
}`,
      );
      writeExceptionModule(
        "libs/alpha/alpha-early.exception.ts",
        `export class AlphaEarlyException extends BaseException {
  public code = 1;
  public error = "alpha_early";
  public error_description = "alpha failed early";
  public scope = 1;
}`,
      );
      writeExceptionModule(
        "apps/zero/zero.exception.ts",
        `export class ZeroException extends BaseException {
  public code = 0;
  public error = "zero_error";
  public error_description = "zero failed";
  public scope = 0;
}`,
      );
      writeExceptionModule(
        "libs/oidc-runtime/runtime.exception.ts",
        `export class OidcRuntimeException extends BaseException {
  public code = 1;
  public error = "runtime_error";
  public error_description = "runtime failed";
  public scope = 4;
}`,
      );
      writeExceptionModule(
        "libs/alpha/look-alike.exception.ts",
        `export class LookAlikeException {
  public code = 9;
  public error = "look_alike";
  public error_description = "not a BaseException";
  public http_status_code = 500;
  public scope = 1;
}`,
      );
      writeExceptionModule(
        "libs/alpha/negative-scope.exception.ts",
        `export class NegativeScopeException extends BaseException {
  public code = 3;
  public scope = -1;
}`,
      );
      writeExceptionModule(
        "libs/alpha/missing-code.exception.ts",
        `export class MissingCodeException extends BaseException {
  public code = null;
  public scope = 1;
}`,
      );
      writeExceptionModule(
        "libs/alpha/unknown-status.exception.ts",
        `export class UnknownStatusException extends BaseException {
  public code = 4;
  public http_status_code = 999;
  public scope = 1;
}`,
      );

      // When
      await Runner.run();

      // Then
      expect({
        doc: readFileSync(join(workdir, "_doc/erreurs.md"), "utf8"),
        logs: jest.mocked(console.log).mock.calls,
      }).toStrictEqual({
        doc: `# Codes d’erreur généraux

## @fc/zero

| Code d'erreur                                   | Classe                                          | Code HTTP | error      | error_description |
| ----------------------------------------------- | ----------------------------------------------- | --------- | ---------- | ----------------- |
| [<b>000000</b>](../apps/zero/zero.exception.ts) | [ZeroException](../apps/zero/zero.exception.ts) | 500       | zero_error | zero failed       |

## @fc/alpha

| Code d'erreur                                           | Classe                                                        | Code HTTP | error       | error_description  |
| ------------------------------------------------------- | ------------------------------------------------------------- | --------- | ----------- | ------------------ |
| [<b>010001</b>](../libs/alpha/alpha-early.exception.ts) | [AlphaEarlyException](../libs/alpha/alpha-early.exception.ts) | 500       | alpha_early | alpha failed early |
| [<b>010002</b>](../libs/alpha/alpha-late.exception.ts)  | [AlphaLateException](../libs/alpha/alpha-late.exception.ts)   | 400       | alpha_late  | alpha failed late  |
`,
        logs: [["Generating documentation for exceptions..."]],
      });
    });
  });
});
