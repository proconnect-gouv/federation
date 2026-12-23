import {
  TestingBench,
  alertMessage,
  idpAuthorization,
  pagePath,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-verification.feature#L4-L11
  it("le FI n'est pas MFA-compliant mais j'utilise un e-mail passe-droit", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que la base de données est réinitialisée
      // Et que le fournisseur de service requiert le claim "acr" avec les valeurs "eidas0 eidas0-mfa"
      claims: {
        id_token: {
          acr: { essential: true, values: ["eidas0", "eidas0-mfa"] },
        },
      },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test+mfa@fia2.fr"
    // Quand je clique sur le bouton de connexion
    const { response } =
      await interaction.continueWithEmail("test+mfa@fia2.fr");
    // Alors la page du FI affiche requestedAcrs "eidas0 eidas0-mfa"
    const idpRequest = idpAuthorization(response.headers.location);
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      {
        acr_values: null,
        claims: {
          id_token: {
            amr: null,
            acr: { essential: true, values: ["eidas0", "eidas0-mfa"] },
          },
        },
      },
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-verification.feature#L13-L25
  it("on vérifie mon e-mail, je rafraîchis, un seul e-mail est envoyé", async () => {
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
    // Et que j'entre l'email "pc@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail("pc@fia2.fr");
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1"
    // Et que la page du FI n'affiche pas de requestedAcrs
    const idpRequest = idpAuthorization(
      identityProvider.response.headers.location,
    );
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      {
        acr_values: null,
        claims: {
          id_token: {
            amr: null,
            acr: { essential: true, values: ["eidas1", "eidas2", "eidas3"] },
          },
        },
      },
    );
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({ acr: "eidas1" });
    // Et que je suis redirigé vers la page de vérification de l'email
    assert.equal(signedIn.response.status, 200);
    assert.equal(pagePath(signedIn.response), "/api/v2/verify-email");
    // Et qu'un e-mail a été envoyé à "pc@fia2.fr"
    assert.equal(
      alertMessage(signedIn.response.text, "info"),
      "Vérifiez les emails envoyés à pc@fia2.fr.",
    );
    // Et que je rafraîchis la page
    await serviceProvider.get(pagePath(signedIn.response));
    // Alors la boîte de réception contient 1 e-mail
    assert.equal(bench.mails.length, 1);
  });
});
