import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  errorPageCode,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L50-L56
  it("Connexion d'un usager - erreur scope vide", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert l'accès aux informations des scopes "vide"
      scope: undefined,
    });
    // Quand je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
    // Et je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y000400"
    assert.equal(errorPageCode(response.text), "Y000400");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L58-L65
  it("Connexion d'un usager - erreur scope openid manquant", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert l'accès aux informations des scopes "obligatoires sans openid"
      scope: "uid given_name usual_name email",
    });
    // Quand je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
    // Alors je suis redirigé vers la page erreur du fournisseur de service
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    assert.ok(spCallback(response.headers.location).params.has("error"));
    // Et le titre de l'erreur fournisseur de service est "invalid_request"
    assert.equal(
      callbackParams(response.headers.location).get("error"),
      "invalid_request",
    );
    // Et la description de l'erreur fournisseur de service est "openid%20scope%20must%20be%20requested%20when%20using%20the%20claims%20parameter"
    assert.equal(
      callbackParams(response.headers.location).get("error_description"),
      "openid scope must be requested when using the claims parameter",
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L67-L74
  it("Connexion d'un usager - erreur FS non habilité pour ce scope", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "non habilité à demander le scope belonging_population"
    const serviceProvider = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service requiert l'accès aux informations des scopes "obligatoires et belonging_population"
        scope: "openid uid given_name usual_name email belonging_population",
      },
      { serviceProvider: "FSA3-LOW" },
    );
    // Quand je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
    // Alors je suis redirigé vers la page erreur du fournisseur de service
    assert.equal(
      spCallback(response.headers.location).redirectUri,
      serviceProviders["FSA3-LOW"].redirect_uris[0],
    );
    assert.ok(spCallback(response.headers.location).params.has("error"));
    // Et le titre de l'erreur fournisseur de service est "invalid_scope"
    assert.equal(
      callbackParams(response.headers.location).get("error"),
      "invalid_scope",
    );
    // Et la description de l'erreur fournisseur de service est "requested%20scope%20is%20not%20allowed"
    assert.equal(
      callbackParams(response.headers.location).get("error_description"),
      "requested scope is not allowed",
    );
  });
});
