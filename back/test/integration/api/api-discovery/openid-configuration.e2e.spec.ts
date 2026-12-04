import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildOpenidConfiguration } from "#src/maintenance/openid-configuration";
import { TestingBench } from "#testing";
import TEST_CONFIG from "../../../../apps/core-fca-low/.mocks/config";

// Guards against drift between the static maintenance discovery document and
// the one served by `oidc-provider` (new scope, claim, acr…).
describe("GET /.well-known/openid-configuration", () => {
  it("should match the static maintenance discovery document", async () => {
    const { issuer } = TEST_CONFIG.OidcProvider;
    await using bench = await TestingBench.createTestBench();

    const { text } = await bench.request.get(
      "/.well-known/openid-configuration",
    );
    // The test bench serves endpoints on its ephemeral local origin.
    const served = JSON.parse(text.replace(/http:\/\/[^/"]+/g, issuer));

    assert.deepStrictEqual(served, buildOpenidConfiguration(issuer));
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-discovery.feature#L5-L17
  it("should answer JSON without setting a cookie", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request.get(
      "/.well-known/openid-configuration",
    );

    assert.deepStrictEqual(
      {
        contentType: response.headers["content-type"],
        setCookie: response.headers["set-cookie"],
        status: response.status,
      },
      {
        contentType: "application/json; charset=utf-8",
        setCookie: undefined,
        status: 200,
      },
    );
  });
});
