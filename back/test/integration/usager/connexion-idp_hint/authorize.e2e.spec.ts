import { identityProviders } from "#seed/identity-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  idpAuthorization,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-idp_hint.feature#L4-L11
  it("Connexion avec idp_hint valide", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Quand je rentre l'id du fournisseur d'identité "par défaut" dans le champ idp_hint
      idp_hint: identityProviders.mock_idp1.uid,
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Alors je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(interaction.response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Et je m'authentifie
    const signedIn = await serviceProvider
      .atIdentityProvider(interaction.response)
      .authenticate({
        account: { email: "test@fia1.fr", sub: "test@fia1.fr" },
      });
    // Et je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-idp_hint.feature#L43-L49
  it("Connexion avec idp_hint invalide", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que je rentre un id qui ne correspond à aucun fournisseur d'identité dans le champ idp_hint
      idp_hint: "not-an-idp-id",
    });
    // Quand je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
    // Alors je suis redirigé vers la page erreur du fournisseur de service
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    assert.ok(spCallback(response.headers.location).params.has("error"));
    // Et le titre de l'erreur fournisseur de service est "idp_hint_not_found"
    assert.equal(
      callbackParams(response.headers.location).get("error"),
      "idp_hint_not_found",
    );
    // Et la description de l'erreur fournisseur de service est "provided%20idp_hint%20could%20not%20be%20found"
    assert.equal(
      callbackParams(response.headers.location).get("error_description"),
      "provided idp_hint could not be found",
    );
  });
});
