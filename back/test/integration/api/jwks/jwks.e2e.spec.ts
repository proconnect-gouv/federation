import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/jwks", () => {
  Scenario("expose les seules clés publiques de signature", ({ I }) => {
    I.fetch("/api/v2/jwks", {});
    I.seeResponse({
      status: 200,
      headers: { "content-type": "application/jwk-set+json; charset=utf-8" },
    });
    it("liste les clés ES256 et RS256 sans partie privée", () => {
      const { keys } = JSON.parse(I.response.text);
      assert.deepEqual(
        keys.map(({ alg, kid, kty, use }) => ({ alg, kid, kty, use })),
        [
          { alg: "ES256", kid: "pkcs11:ES256:hsm", kty: "EC", use: "sig" },
          { alg: "RS256", kid: "rs256-test", kty: "RSA", use: "sig" },
        ],
      );
      assert.ok(keys.every((key) => !("d" in key)));
    });
  });
});
