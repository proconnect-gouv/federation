import { serviceProviders } from "#seed/service-providers";
import { TestingBench, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize/:uid", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-authorise.feature#L4-L12
  it("Connexion à un FS qui limite les emails avec un email authorisé", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "avec une restriction de domaine email attaché"
    const serviceProvider = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service requiert l'accès aux informations du scope "obligatoires"
        scope: "openid uid given_name usual_name email",
      },
      { serviceProvider: "FSA3-LOW" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "domaine-autorise@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "domaine-autorise@fia1.fr",
    );
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Alors je suis redirigé vers la page fournisseur de service "avec une restriction de domaine email attaché"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      serviceProviders["FSA3-LOW"].redirect_uris[0],
    );
    // Et je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
  });
});
