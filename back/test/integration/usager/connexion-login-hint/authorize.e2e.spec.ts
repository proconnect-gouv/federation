import { TestingBench, idpAuthorization, pagePath } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-login-hint.feature#L13-L23
  it("Le FS fournit le login_hint à ProConnect", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service envoie le login_hint "test-login-hint@fia1.fr"
      login_hint: "test-login-hint@fia1.fr",
    });
    // Quand je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Alors je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(interaction.response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Et le champ identifiant correspond à "test-login-hint@fia1.fr"
    assert.equal(
      idpAuthorization(interaction.response.headers.location).login_hint,
      "test-login-hint@fia1.fr",
    );
    // Lorsque je m'authentifie
    const signedIn = await serviceProvider
      .atIdentityProvider(interaction.response)
      .authenticate();
    // Alors je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    const serviceProvider2 = bench.visitServiceProvider({
      // Lorsque le fournisseur de service envoie le login_hint "test-login-hint@fia2.fr"
      login_hint: "test-login-hint@fia2.fr",
    });
    // Et je clique sur le bouton ProConnect
    const { response } = await serviceProvider2.clickProConnect();
    // Alors le champ identifiant correspond à "test-login-hint@fia2.fr"
    assert.equal(
      idpAuthorization(response.headers.location).login_hint,
      "test-login-hint@fia2.fr",
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-login-hint.feature#L25-L29
  it("Le FS fournit le login_hint d'un usager multi FI", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service envoie le login_hint "test@polyfi.fr"
      login_hint: "test@polyfi.fr",
    });
    // Et que je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
    // Et je suis redirigé vers la page permettant la selection d'un fournisseur d'identité
    assert.equal(response.status, 200);
    assert.equal(pagePath(response), "/api/v2/identity-provider-selection");
  });
});
