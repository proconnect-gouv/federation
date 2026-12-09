import { TestingBench, idpAuthorization, jwtPayload } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L5-L15
    { acr: "eidas1" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L5-L16
    { acr: "eidas2" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L5-L17
    { acr: "eidas3" },
  ]) {
    it(`Authentification avec acr "${row.acr}" exigé`, async () => {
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
      // Et je m'authentifie
      const signedIn = await identityProvider.authenticate();
      // Alors la cinématique a utilisé le niveau de sécurité "<acr>"
      const idpRequest = idpAuthorization(
        identityProvider.response.headers.location,
      );
      assert.deepEqual(
        { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
        {
          acr_values: null,
          claims: {
            id_token: { amr: null, acr: { essential: true, value: row.acr } },
          },
        },
      );
      const token = await serviceProvider.token(signedIn.code);
      const idToken = jwtPayload(token.body.id_token);
      assert.equal(idToken.acr, row.acr);
    });
  }

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L49-L60
    { acrValues: "eidas1", actualAcr: "eidas1", forwardedAcrValues: "eidas1" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L49-L61
    { acrValues: "inconnu", actualAcr: "eidas1", forwardedAcrValues: null },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L49-L62
    {
      acrValues: "eidas2 eidas3",
      actualAcr: "eidas2",
      forwardedAcrValues: "eidas2 eidas3",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L49-L63
    {
      acrValues: "inconnu eidas3",
      actualAcr: "eidas3",
      forwardedAcrValues: "eidas3",
    },
  ]) {
    it(`identification niveau "${row.acrValues}" utilise "${row.actualAcr}"`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider({
        // Et que le fournisseur de service demande un niveau de sécurité "<acrValues>" via acr_values
        acr_values: row.acrValues,
      });
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "test@fia1.fr"
      // Quand je clique sur le bouton de connexion
      const identityProvider =
        await interaction.continueWithEmail("test@fia1.fr");
      // Et je m'authentifie
      const signedIn = await identityProvider.authenticate();
      // Alors la cinématique a utilisé le niveau de sécurité "<actualAcr>"
      const idpRequest = idpAuthorization(
        identityProvider.response.headers.location,
      );
      assert.deepEqual(
        { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
        {
          acr_values: row.forwardedAcrValues,
          claims: { id_token: { amr: null, acr: null } },
        },
      );
      const token = await serviceProvider.token(signedIn.code);
      const idToken = jwtPayload(token.body.id_token);
      assert.equal(idToken.acr, row.actualAcr);
    });
  }

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L65-L73
  it("FI retourne le niveau eidas3", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service demande un niveau de sécurité "eidas1" via acr_values
      acr_values: "eidas1",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas3"
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate({ acr: "eidas3" });
    // Alors la cinématique a utilisé le niveau de sécurité "eidas3"
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas3");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L75-L83
  it("FI retourne un niveau inconnu", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service demande un niveau de sécurité "eidas1" via acr_values
      acr_values: "eidas1",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que le fournisseur d'identité garantit un niveau de sécurité "inconnu"
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate({ acr: "inconnu" });
    // Alors la cinématique a utilisé le niveau de sécurité "eidas1"
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas1");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L85-L92
  it("aucun niveau de sécurité requis", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "acr"
      claims: { id_token: { acr: { essential: true } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Alors la cinématique a utilisé le niveau de sécurité "eidas1"
    const idpRequest = idpAuthorization(
      identityProvider.response.headers.location,
    );
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      { acr_values: "eidas1", claims: { id_token: { amr: null, acr: null } } },
    );
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas1");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-acr.feature#L94-L103
  it("le FI n'est pas MFA-compliant et retourne un claim acr demandé", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "acr" avec les valeurs "eidas0-mfa eidas1-mfa eidas2 eidas3"
      claims: {
        id_token: {
          acr: {
            essential: true,
            values: ["eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3"],
          },
        },
      },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia2.fr");
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1-mfa"
    // Et que la page du FI n'affiche pas de requestedAcrs
    const idpRequest = idpAuthorization(
      identityProvider.response.headers.location,
    );
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      { acr_values: null, claims: { id_token: { amr: null, acr: null } } },
    );
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate({ acr: "eidas1-mfa" });
    // Alors la cinématique a utilisé le niveau de sécurité "eidas1-mfa"
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas1-mfa");
  });
});
