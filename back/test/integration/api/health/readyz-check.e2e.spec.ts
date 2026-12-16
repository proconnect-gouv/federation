import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/readyz/:check", () => {
  Scenario("répond ok pour un service disponible", ({ I }) => {
    I.fetch("/api/v2/readyz/mongodb", {});
    I.seeResponse({ status: 200 });
    it("le corps nomme le service ok", () => {
      assert.equal(I.response.text, "[+]mongodb ok");
    });
  });
});
