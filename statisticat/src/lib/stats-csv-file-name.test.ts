import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isStatsCsvFileName,
  formatStatsCsvFileName,
} from "./stats-csv-file-name.ts";

describe("formatStatsCsvFileName", () => {
  it("names the file after the Nubo env and the day", () => {
    assert.equal(
      formatStatsCsvFileName("nubo12", "20231115"),
      "fcastats_k8s-nubo12_20231115.csv",
    );
  });

  it("is recognized by isStatsCsvFileName", () => {
    assert.ok(isStatsCsvFileName(formatStatsCsvFileName("nubo11", "20261209")));
  });
});

describe("isStatsCsvFileName", () => {
  for (const key of [
    "grist/fournisseurs-de-service_k8s-nubo11_20261209.csv",
    "grist/fcastats_k8s-nubo12_20231115.csv",
    "fcastats_k8s-nubo12_20231115.csv.bak",
    "fcastats_k8s-nubo12_2023-11-15.csv",
    "export.csv",
  ]) {
    it(`rejects ${key}`, () => {
      assert.equal(isStatsCsvFileName(key), false);
    });
  }
});
