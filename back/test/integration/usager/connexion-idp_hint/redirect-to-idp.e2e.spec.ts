import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  idpAuthorization,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-idp_hint.feature#L13-L26
  it("Connexion avec idp_hint valide et session ouverte avec le même FI", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Alors je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(identityProvider.response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Et je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // Quand je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que je rentre l'id du fournisseur d'identité "par défaut" dans le champ idp_hint
        idp_hint: identityProviders.mock_idp1.uid,
      },
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const { response } = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-idp_hint.feature#L28-L41
  it("Connexion avec idp_hint valide et session ouverte avec un FI différent", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Alors je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(identityProvider.response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Et je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // Quand je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que je rentre l'id du fournisseur d'identité "second FI" dans le champ idp_hint
        idp_hint: identityProviders.mock_idp2.uid,
      },
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const { response } = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page login du fournisseur d'identité "second FI"
    assert.equal(
      idpAuthorization(response.headers.location).origin,
      "https://fia2-low.docker.dev-franceconnect.fr",
    );
  });
});
