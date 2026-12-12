import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize/:uid", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L33-L46
    { acr: "eidas1", idpAcr: "eidas2" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L33-L47
    { acr: "eidas2", idpAcr: "eidas1" },
  ]) {
    it(`Erreur d'authentification avec un acr "${row.acr}" exigé et un acr "${row.idpAcr}"`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider({
        // Et que le fournisseur de service requiert un niveau de sécurité "<acr>"
        claims: { id_token: { acr: { essential: true, value: row.acr } } },
      });
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "test@fia1.fr"
      // Quand je clique sur le bouton de connexion
      const identityProvider =
        await interaction.continueWithEmail("test@fia1.fr");
      // Et le fournisseur d'identité garantit un niveau de sécurité "<idpAcr>"
      // Et je m'authentifie
      const { response } = await identityProvider.authenticate({
        acr: row.idpAcr,
      });
      // Alors je suis redirigé vers la page erreur du fournisseur de service
      assert.equal(
        spCallback(response.headers.location).redirectUri,
        MOCK_SP_QUERY.redirect_uri,
      );
      assert.ok(spCallback(response.headers.location).params.has("error"));
      // Et le titre de l'erreur fournisseur de service est "access_denied"
      assert.equal(
        callbackParams(response.headers.location).get("error"),
        "access_denied",
      );
      // Et la description de l'erreur fournisseur de service est "requested%20ACRs%20could%20not%20be%20satisfied"
      assert.equal(
        callbackParams(response.headers.location).get("error_description"),
        "requested ACRs could not be satisfied",
      );
    });
  }
});
