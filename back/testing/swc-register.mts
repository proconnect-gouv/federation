import { transformSync } from "@swc/core";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

declare global {
  namespace NodeJS {
    interface Module {
      _compile(code: string, filename: string): void;
    }
  }
}

createRequire(import.meta.url).extensions[".ts"] = (module, filename) => {
  const { code } = transformSync(readFileSync(filename, "utf8"), {
    filename,
    jsc: {
      keepClassNames: true,
      parser: { decorators: true, dynamicImport: true, syntax: "typescript" },
      target: "es2023",
      transform: {
        decoratorMetadata: true,
        legacyDecorator: true,
        useDefineForClassFields: true,
      },
    },
    module: { type: "commonjs" },
    sourceMaps: "inline",
  });
  module._compile(code, filename);
};
