import { TestingBench, idpEndSession } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/session/end", () => {
  it("l'usager qui se déconnecte est redirigé vers la déconnexion du FI sans client_id", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);

    const { endSession } = await serviceProvider.logout(token.body.id_token);

    assert.deepEqual(idpEndSession(endSession.headers.location), {
      endpoint: "https://fia1-low.docker.dev-franceconnect.fr/session/end",
      idTokenHintIssuer: "https://fia1-low.docker.dev-franceconnect.fr",
      postLogoutRedirectUri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
    });
  });
});
