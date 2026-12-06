import { TestingBench } from "#testing";

import TEST_CONFIG from "../../.mocks/config";
import { buildOpenidConfiguration } from "./openid-configuration";

// Guards against drift between the static maintenance discovery document and
// the one served by `oidc-provider` (new scope, claim, acr…).
describe("maintenance openid-configuration", () => {
  it("matches the discovery document served by oidc-provider", async () => {
    const { issuer } = TEST_CONFIG.OidcProvider;
    await using bench = await TestingBench.create().start();

    const { text } = await bench.get(
      "/api/v2/.well-known/openid-configuration",
    );
    // The test bench serves endpoints on its ephemeral local origin.
    const served = JSON.parse(
      text.replace(/http:\/\/[^/"]+\/api\/v2/g, issuer),
    );

    expect(served).toEqual(buildOpenidConfiguration(issuer));
  }, 30_000);
});
