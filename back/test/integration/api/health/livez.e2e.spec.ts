import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/livez", () => {
  Scenario("répond ok", ({ I }) => {
    I.fetch("/api/v2/livez", {});
    I.seeResponse({ status: 200 });
    it("le corps est ok", () => {
      assert.equal(I.response.text, "ok");
    });
  });
});
