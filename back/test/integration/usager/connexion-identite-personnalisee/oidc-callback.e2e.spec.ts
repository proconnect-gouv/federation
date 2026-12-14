import {
  COMMUNE_DE_CLAMART_SIRET,
  TestingBench,
  errorPageCode,
  errorPageTitle,
  invalidIdentityReport,
  supportLink,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/oidc-callback", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-identite-personnalisee.feature#L14-L24
  it("Connexion d'un usager - mauvais format d'email et vérification de l'erreur", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({
        belonging_population: "agent",
        "chorusdt:matricule": "USER_AGC",
        "chorusdt:societe": "CHT",
        given_name: "John",
        organizational_unit: "comptabilite",
        phone_number: "+49 000 000000",
        siren: "219200235",
        siret: COMMUNE_DE_CLAMART_SIRET,
        uid: "1",
        usual_name: "Doe",
        email_verified: false,
        phone_number_verified: false,
        sub: "1",
      })
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand j'utilise un compte usager avec email incorrect
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate({
      account: { email: "incorrect" },
    });
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500006"
    assert.equal(errorPageCode(response.text), "Y500006");
    // Et le lien vers le support est affiché
    const link = supportLink(response.text);
    assert.equal(link?.to, "support+federation@proconnect.gouv.fr");
    // Et le lien correspond à l'erreur Y500006 avec l'email "incorrect"
    const report = invalidIdentityReport(link?.body);
    assert.ok(report);
    assert.deepEqual(report.constraints, [
      { isEmail: "email must be an email" },
    ]);
    const { aud, exp, iat, iss, ...identity } = report.identity;
    assert.deepEqual(identity, {
      belonging_population: "agent",
      "chorusdt:matricule": "USER_AGC",
      "chorusdt:societe": "CHT",
      email: "incorrect",
      email_verified: false,
      given_name: "John",
      organizational_unit: "comptabilite",
      phone_number: "+49 000 000000",
      phone_number_verified: false,
      siren: "219200235",
      siret: COMMUNE_DE_CLAMART_SIRET,
      sub: "1",
      uid: "1",
      usual_name: "Doe",
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-identite-personnalisee.feature#L26-L34
  it("Connexion d'un usager - pas d'email", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand j'utilise un compte usager sans email
    // Et je m'authentifie
    const { response } = await identityProvider.authenticate({
      account: { email: "" },
    });
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500006"
    assert.equal(errorPageCode(response.text), "Y500006");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-identite-personnalisee.feature#L36-L47
  it("Connexion d'un usager avec un FI sans supportEmail - mauvais format d'email et vérification de l'erreur", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({
        belonging_population: "agent",
        "chorusdt:matricule": "USER_AGC",
        "chorusdt:societe": "CHT",
        given_name: "John",
        organizational_unit: "comptabilite",
        phone_number: "+49 000 000000",
        siren: "219200235",
        siret: COMMUNE_DE_CLAMART_SIRET,
        uid: "1",
        usual_name: "Doe",
        email_verified: false,
        phone_number_verified: false,
        sub: "1",
      })
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia2.fr");
    // Quand j'utilise un compte usager avec email incorrect
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate({
      account: { email: "incorrect" },
    });
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500006"
    assert.equal(errorPageCode(response.text), "Y500006");
    // Et le lien vers le support est affiché
    const link = supportLink(response.text);
    assert.equal(link?.to, "support+federation@proconnect.gouv.fr");
    // Et le lien correspond à l'erreur Y500006 avec l'email "incorrect"
    const report = invalidIdentityReport(link?.body);
    assert.ok(report);
    assert.deepEqual(report.constraints, [
      { isEmail: "email must be an email" },
    ]);
    const { aud, exp, iat, iss, ...identity } = report.identity;
    assert.deepEqual(identity, {
      belonging_population: "agent",
      "chorusdt:matricule": "USER_AGC",
      "chorusdt:societe": "CHT",
      email: "incorrect",
      email_verified: false,
      given_name: "John",
      organizational_unit: "comptabilite",
      phone_number: "+49 000 000000",
      phone_number_verified: false,
      siren: "219200235",
      siret: COMMUNE_DE_CLAMART_SIRET,
      sub: "1",
      uid: "1",
      usual_name: "Doe",
    });
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-identite-personnalisee.feature#L59-L68
  it("Connexion d'un usager - mauvais format de siret sans siret par défaut", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia2.fr");
    // Quand j'utilise un compte usager avec siret incorrect
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate({
      account: { siret: "incorrect" },
    });
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500006"
    assert.equal(errorPageCode(response.text), "Y500006");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-identite-personnalisee.feature#L70-L79
  it("Connexion d'un usager - siret non fourni sans siret par défaut", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withIdentityProviderAccount({})
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia2.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia2.fr");
    // Quand j'utilise un compte usager dont le FI ne fournit pas le siret
    // Et que je m'authentifie
    const { response } = await identityProvider.authenticate();
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le code d'erreur est "Y500006"
    assert.equal(errorPageCode(response.text), "Y500006");
  });

  it("Connexion d'un usager - API Entreprise ne connaît pas le siret, l'usager voit que la vérification de son organisation est indisponible", async () => {
    await using bench = await TestingBench.create()
      .withApiEntreprise({
        [COMMUNE_DE_CLAMART_SIRET]: Response.json(
          {
            errors: [
              {
                code: "00301",
                detail: "Le siret indiqué n'existe pas ou n'est pas connu.",
                title: "Entité non trouvée",
              },
            ],
          },
          { status: 404 },
        ),
      })
      .withDevelopmentSeed()
      .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET })
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const { response } = await identityProvider.authenticate();
    assert.deepEqual(
      {
        code: errorPageCode(response.text),
        status: response.status,
        title: errorPageTitle(response.text),
      },
      {
        code: "Y500028",
        status: 503,
        title: "Vérification de votre organisation temporairement indisponible",
      },
    );
  });
});
