import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/readyz", () => {
  Scenario("répond ok quand tous les services sont disponibles", ({ I }) => {
    I.fetch("/api/v2/readyz", {});
    I.seeResponse({ status: 200 });
    it("le corps est ok", () => {
      assert.equal(I.response.text, "ok");
    });
  });

  Scenario("détaille l'état de chaque service en verbose", ({ I }) => {
    I.fetch("/api/v2/readyz?verbose", {});
    I.seeResponse({ status: 200 });
    it("le corps liste chaque service ok", () => {
      assert.equal(
        I.response.text,
        [
          "[+]mongodb ok",
          "[+]redis ok",
          "[+]api-entreprise ok",
          "[+]mailer ok",
          "[+]hyyyperbridge ok",
          "readyz check passed",
        ].join("\n"),
      );
    });
  });

  Scenario("exclut plusieurs services de la vérification", ({ I }) => {
    I.fetch(
      "/api/v2/readyz?exclude=api-entreprise&exclude=hyyyperbridge&verbose",
      {},
    );
    I.seeResponse({ status: 200 });
    it("le corps marque les services exclus", () => {
      assert.match(I.response.text, /^\[\+\]api-entreprise excluded: ok$/m);
      assert.match(I.response.text, /^\[\+\]hyyyperbridge excluded: ok$/m);
      assert.match(I.response.text, /readyz check passed$/);
    });
  });
});
