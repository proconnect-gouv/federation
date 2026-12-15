import { CryptographyService } from "#libs/cryptography";
import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import TEST_CONFIG from "../../../../apps/core-fca-low/.mocks/config";

const CLIENT_ID =
  "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950";
const PREVIOUS_CLIENT_SECRET =
  "a970fc88b3111fcfdce515c2ee03488d8a349e5379a3ba2aa48c225dcea243a5";
const NEW_CLIENT_SECRET =
  "0f3c4c0e5a8b4d2e9f1a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e";

const ONE_DAY = 24 * 60 * 60 * 1000;

// The new secret is current, the one the FS still uses becomes the previous one.
async function rotateClientSecret(bench: TestingBench, expiresAt: Date) {
  const cryptography = bench.app.get(CryptographyService);
  const { clientSecretEncryptKey } = TEST_CONFIG.ServiceProviderAdapterMongo;
  await bench.updateServiceProvider(CLIENT_ID, {
    $set: {
      client_secret: cryptography.encryptSymetric(
        clientSecretEncryptKey,
        NEW_CLIENT_SECRET,
      ),
      previous_client_secret: cryptography.encryptSymetric(
        clientSecretEncryptKey,
        PREVIOUS_CLIENT_SECRET,
      ),
      previous_client_secret_expires_at: expiresAt,
    },
  });
}

function revoke(bench: TestingBench, clientSecret: string) {
  return bench.agent.post("/api/v2/token/revocation").type("form").send({
    client_id: CLIENT_ID,
    client_secret: clientSecret,
    token: "unknown-token-of-at-least-forty-three-characters",
  });
}

describe("client secret rotation", () => {
  it("accepts both the new and the previous client secret until the previous one expires", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    await rotateClientSecret(bench, new Date(Date.now() + ONE_DAY));

    assert.equal((await revoke(bench, NEW_CLIENT_SECRET)).status, 200);
    assert.equal((await revoke(bench, PREVIOUS_CLIENT_SECRET)).status, 200);
  });

  it("refuses the previous client secret once it expired", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    await rotateClientSecret(bench, new Date(Date.now() - ONE_DAY));

    assert.equal((await revoke(bench, NEW_CLIENT_SECRET)).status, 200);
    const response = await revoke(bench, PREVIOUS_CLIENT_SECRET);
    assert.equal(response.status, 401);
    assert.equal(response.body.error, "invalid_client");
  });
});
