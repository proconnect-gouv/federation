import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/jwks", () => {
  it("API jwks - expose les clés publiques de signature", async () => {
    await using bench = await TestingBench.create().start();
    const response = await bench.get("/api/v2/jwks");
    assert.equal(response.status, 200);
    assert.equal(response.type, "application/jwk-set+json");
    const { keys } = JSON.parse(response.text);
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
