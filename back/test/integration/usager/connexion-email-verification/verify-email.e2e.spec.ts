import { SessionBackendStorageService } from "#libs/session/services/session-backend-storage.service";
import {
  TestingBench,
  alertMessage,
  dataAttribute,
  errorPageCode,
  formOf,
  idpAuthorization,
  pagePath,
  submitForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
describe("GET /api/v2/verify-email", () => {
  it("l'envoi de mon premier e-mail de vérification échoue, le compte à rebours du renvoi démarre maintenant", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withFailingMailer()
      .start();
    const cooldown = 10 * 60 * 1000;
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
    const identityProvider = await interaction.continueWithEmail("pc@fia2.fr");
    // Quand je m'authentifie avec un niveau de sécurité "eidas1" et que l'envoi de l'e-mail échoue
    const before = Date.now();
    const { response } = await identityProvider.authenticate({ acr: "eidas1" });
    const after = Date.now();
    // Alors je vois le message d'erreur et un compte à rebours qui démarre maintenant
    const countdownEndDate = Date.parse(
      dataAttribute(response.text, "countdown-end-date") ?? "",
    );
    assert.deepEqual(
      {
        countdownStartsNow:
          countdownEndDate >= before + cooldown &&
          countdownEndDate <= after + cooldown,
        error: alertMessage(response.text, "error"),
        path: pagePath(response),
      },
      {
        countdownStartsNow: true,
        error:
          "Une erreur est survenue lors de l’envoi de l’e-mail de vérification. Veuillez réessayer plus tard.",
        path: "/api/v2/verify-email",
      },
    );
  });
});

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

  it("on rentre le mauvais code, le compte à rebours du renvoi ne redémarre pas", async () => {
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
    const identityProvider = await interaction.continueWithEmail("pc@fia2.fr");
    // Et que je m'authentifie avec un niveau de sécurité "eidas1"
    const { response } = await identityProvider.authenticate({ acr: "eidas1" });
    // Et que je suis sur la page de vérification de l'email
    assert.equal(pagePath(response), "/api/v2/verify-email");
    const countdownEndDate = dataAttribute(response.text, "countdown-end-date");
    // Quand je rentre le code de confirmation "00000000"
    const form = formOf(response.text, "Continuer");
    assert.ok(form);
    const page = await submitForm({
      agent: bench.agent,
      body: { ...form.fields, verify_email_token: "00000000" },
      path: form.action,
    });
    // Alors je vois le message d'erreur et le même compte à rebours
    assert.deepEqual(
      {
        countdownEndDate: dataAttribute(page.text, "countdown-end-date"),
        error: alertMessage(page.text, "error"),
      },
      { countdownEndDate, error: "Le code rentré est invalide ou expiré." },
    );
  });

  it("on vérifie mon e-mail après un login_hint alors que l'envoi de l'e-mail a échoué, puis je rentre un mauvais code", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withFailingMailer()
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
      // Et que le fournisseur de service envoie le login_hint "pc@fia2.fr"
      login_hint: "pc@fia2.fr",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que je m'authentifie
    const { response } = await serviceProvider
      .atIdentityProvider(interaction.response)
      .authenticate({ acr: "eidas1" });
    // Et que l'envoi de l'e-mail de vérification échoue
    assert.equal(pagePath(response), "/api/v2/verify-email");
    // Et que je rentre le code de confirmation "00000000"
    const form = formOf(response.text, "Continuer");
    assert.ok(form);
    const page = await submitForm({
      agent: bench.agent,
      body: { ...form.fields, verify_email_token: "00000000" },
      path: form.action,
    });
    // Alors je vois le message d'erreur "Le code rentré est invalide ou expiré."
    assert.deepEqual(
      {
        alert: alertMessage(page.text, "error"),
        errorCode: errorPageCode(page.text),
      },
      { alert: "Le code rentré est invalide ou expiré.", errorCode: undefined },
    );
  });

  it("l'envoi de l'e-mail de vérification échoue alors que la session ne peut pas être sauvegardée", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withFailingMailer()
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
      // Et que le fournisseur de service envoie le login_hint "pc@fia2.fr"
      login_hint: "pc@fia2.fr",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que Redis refuse d'enregistrer la session dès qu'elle contient un jeton CSRF
    const backendStorage = bench.app.get(SessionBackendStorageService);
    const save = backendStorage.save.bind(backendStorage);
    backendStorage.save = (id, data) =>
      data.Csrf ? Promise.reject(new Error("EXECABORT")) : save(id, data);

    // Quand je m'authentifie et que l'envoi de l'e-mail de vérification échoue
    const { response } = await serviceProvider
      .atIdentityProvider(interaction.response)
      .authenticate({ acr: "eidas1" });

    // Alors je vois la page de vérification de l'e-mail avec le message d'erreur
    assert.deepEqual(
      {
        alert: alertMessage(response.text, "error"),
        path: pagePath(response),
      },
      {
        alert:
          "Une erreur est survenue lors de l’envoi de l’e-mail de vérification. Veuillez réessayer plus tard.",
        path: "/api/v2/verify-email",
      },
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
