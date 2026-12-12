import { serviceProviders } from "#seed/service-providers";
import { TestingBench, errorPageCode, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/interaction/:uid/verify", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-secteur-prive.feature#L21-L36
  it("Une session obtenue auprès d'un FS acceptant le privé ne permet pas de se connecter à un FS public", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Étant donné que je navigue sur la page fournisseur de service "acceptant le privé"
    const serviceProvider = bench.visitServiceProvider(
      {},
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "albus.dumbledore@example.com"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "albus.dumbledore@example.com",
    );
    // Et que j'utilise un compte usager d'une organisation privée
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({
      account: { siret: "41816609600069" },
    });
    // Et que je suis redirigé vers la page fournisseur de service "acceptant le privé"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    // Et que je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // Et que je navigue sur la page fournisseur de service "par défaut"
    const serviceProvider2 = bench.visitServiceProvider();
    // Et que je paramètre un intercepteur pour ne pas afficher la page interaction
    // Et que je clique sur le bouton ProConnect
    const page = await serviceProvider2.authorize();
    // Quand je navigue directement sur la page de vérification de l'interaction
    const page2 = await serviceProvider2.get(
      `${new URL(page.headers.location, "http://localhost").pathname}/verify`,
    );
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(page2.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500015"
    assert.equal(errorPageCode(page2.text), "Y500015");
  });
});
