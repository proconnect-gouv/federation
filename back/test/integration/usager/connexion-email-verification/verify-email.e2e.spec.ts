import {
  TestingBench,
  alertMessage,
  formOf,
  idpAuthorization,
  pagePath,
  submitForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/verify-email", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-verification.feature#L27-L40
  it("on vérifie mon e-mail mais je rentre le mauvais code", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que la base de données est réinitialisée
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
      { acr_values: null, claims: { id_token: { amr: null, acr: null } } },
    );
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate({ acr: "eidas1" });
    // Et que je suis redirigé vers la page de vérification de l'email
    assert.equal(response.status, 200);
    assert.equal(pagePath(response), "/api/v2/verify-email");
    // Et qu'un e-mail a été envoyé à "pc@fia2.fr"
    assert.equal(
      alertMessage(response.text, "info"),
      "Vérifiez les emails envoyés à pc@fia2.fr.",
    );
    // Et que je rentre le code de confirmation " 00000000 "
    const form = formOf(response.text, "Continuer");
    assert.ok(form);
    const page = await submitForm({
      agent: bench.agent,
      body: { ...form.fields, verify_email_token: " 00000000 " },
      path: form.action,
    });
    // Alors je vois le message d'erreur "Le code rentré est invalide ou expiré."
    assert.equal(
      alertMessage(page.text, "error"),
      "Le code rentré est invalide ou expiré.",
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-email-verification.feature#L81-L96
  it("on vérifie mon e-mail, je fais trop de tentatives", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que la base de données est réinitialisée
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
    // Et que j'entre l'email "pc+aaaaaaaaa@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "pc+aaaaaaaaa@fia2.fr",
    );
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1"
    // Et que la page du FI n'affiche pas de requestedAcrs
    const idpRequest = idpAuthorization(
      identityProvider.response.headers.location,
    );
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      { acr_values: null, claims: { id_token: { amr: null, acr: null } } },
    );
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate({ acr: "eidas1" });
    // Et que je suis redirigé vers la page de vérification de l'email
    assert.equal(response.status, 200);
    assert.equal(pagePath(response), "/api/v2/verify-email");
    // Et qu'un e-mail a été envoyé à "pc+aaaaaaaaa@fia2.fr"
    assert.equal(
      alertMessage(response.text, "info"),
      "Vérifiez les emails envoyés à pc+aaaaaaaaa@fia2.fr.",
    );
    // Et que je rentre le code de confirmation "00000000" 10 fois
    const form = formOf(response.text, "Continuer");
    assert.ok(form);
    for (let attempt = 1; attempt < 10; attempt++)
      await submitForm({
        agent: bench.agent,
        body: { ...form.fields, verify_email_token: "00000000" },
        path: form.action,
      });
    const page = await submitForm({
      agent: bench.agent,
      body: { ...form.fields, verify_email_token: "00000000" },
      path: form.action,
    });
    // Et que je vois le message d'erreur "Le code rentré est invalide ou expiré."
    assert.equal(
      alertMessage(page.text, "error"),
      "Le code rentré est invalide ou expiré.",
    );
    // Et que je rentre le code de confirmation "00000000"
    const form2 = formOf(page.text, "Continuer");
    assert.ok(form2);
    const page2 = await submitForm({
      agent: bench.agent,
      body: { ...form2.fields, verify_email_token: "00000000" },
      path: form2.action,
    });
    // Alors je vois le message d'erreur "Vous avez dépassé le nombre de tentatives autorisées. Veuillez réessayer plus tard."
    assert.equal(
      alertMessage(page2.text, "error"),
      "Vous avez dépassé le nombre de tentatives autorisées. Veuillez réessayer plus tard.",
    );
  });
});
