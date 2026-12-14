import {
  TestingBench,
  formOf,
  idpAuthorization,
  pagePath,
  submitForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/hybridge.feature#L13-L23
  it("Connexion d'un usager via l'hybridge RIE", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fi-rie.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fi-rie.fr");
    // Et que la page d'avertissement d'utilisation du hybridge s'affiche
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.equal(page.status, 200);
    assert.equal(pagePath(page), "/api/v2/rie-idp-warning");
    // Et que je clique sur le bouton "Continuer ici"
    const form = formOf(page.text, "Continuer ici");
    assert.ok(form);
    const page2 = await submitForm({
      agent: bench.agent,
      body: form.fields,
      path: form.action,
    });
    // Et je suis redirigé vers la page login du fournisseur d'identité "Identity Provider RIE - eIDAS faible - ES256"
    assert.equal(
      idpAuthorization(page2.headers.location).origin,
      "https://fia-rie-low.docker.dev-franceconnect.fr",
    );
    // Et je m'authentifie
    const signedIn = await serviceProvider
      .atIdentityProvider(page2)
      .authenticate();
    // Alors je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
  });
});
