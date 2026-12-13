import { identityProviders } from "#seed/identity-providers";
import { COMMUNE_DE_CLAMART_SIRET, TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L16
    {
      scopeType: "tous les scopes",
      scope:
        "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt idp_id idp_acr custom roles organization_label",
      idpAcr: "eidas2",
      claims: {
        uid: "1",
        given_name: "John",
        usual_name: "Doe",
        email: "test@fia1.fr",
        siren: "219200235",
        siret: COMMUNE_DE_CLAMART_SIRET,
        organizational_unit: "comptabilite",
        belonging_population: "agent",
        phone_number: "+49 000 000000",
        "chorusdt:matricule": "USER_AGC",
        "chorusdt:societe": "CHT",
        idp_id: identityProviders.mock_idp1.uid,
        idp_acr: "eidas2",
        custom: { email_verified: false, phone_number_verified: false },
        roles: ["agent_public", "agent_public_territorial"],
        organization_label: "Commune de clamart - Mairie",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L21
    {
      scopeType: "obligatoires",
      scope: "openid uid given_name usual_name email",
      idpAcr: undefined,
      claims: {
        uid: "1",
        given_name: "John",
        usual_name: "Doe",
        email: "test@fia1.fr",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L22
    {
      scopeType: "obligatoires et siren/siret",
      scope: "openid uid given_name usual_name email siren siret",
      idpAcr: undefined,
      claims: {
        uid: "1",
        given_name: "John",
        usual_name: "Doe",
        email: "test@fia1.fr",
        siren: "219200235",
        siret: COMMUNE_DE_CLAMART_SIRET,
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L23
    {
      scopeType: "obligatoires et organizational_unit/phone",
      scope: "openid uid given_name usual_name email organizational_unit phone",
      idpAcr: undefined,
      claims: {
        uid: "1",
        given_name: "John",
        usual_name: "Doe",
        email: "test@fia1.fr",
        organizational_unit: "comptabilite",
        phone_number: "+49 000 000000",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L24
    {
      scopeType: "obligatoires et belonging_population",
      scope: "openid uid given_name usual_name email belonging_population",
      idpAcr: undefined,
      claims: {
        uid: "1",
        given_name: "John",
        usual_name: "Doe",
        email: "test@fia1.fr",
        belonging_population: "agent",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L25
    {
      scopeType: "obligatoires et idp_id",
      scope: "openid uid given_name usual_name email idp_id",
      idpAcr: undefined,
      claims: {
        uid: "1",
        given_name: "John",
        usual_name: "Doe",
        email: "test@fia1.fr",
        idp_id: identityProviders.mock_idp1.uid,
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L26
    {
      scopeType: "obligatoires et idp_acr",
      scope: "openid uid given_name usual_name email idp_acr",
      idpAcr: "eidas2",
      claims: {
        uid: "1",
        given_name: "John",
        usual_name: "Doe",
        email: "test@fia1.fr",
        idp_acr: "eidas2",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L27
    {
      scopeType: "email",
      scope: "openid email",
      idpAcr: undefined,
      claims: { email: "test@fia1.fr" },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L5-L28
    {
      scopeType: "chorusdt",
      scope: "openid chorusdt",
      idpAcr: undefined,
      claims: { "chorusdt:matricule": "USER_AGC", "chorusdt:societe": "CHT" },
    },
  ]) {
    it(`Connexion d'un usager - scope ${row.scopeType}`, async () => {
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
        })
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider({
        // Et que le fournisseur de service requiert l'accès aux informations des scopes "<scopeType>"
        scope: row.scope,
      });
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "test@fia1.fr"
      // Et que je clique sur le bouton de connexion
      const identityProvider =
        await interaction.continueWithEmail("test@fia1.fr");
      // Quand je m'authentifie
      const signedIn = await identityProvider.authenticate({ acr: row.idpAcr });
      // Alors le fournisseur de service "par défaut" a accès aux informations des scopes "<scopeType>" en provenance du FI "par défaut"
      const token = await serviceProvider.token(signedIn.code);
      const userinfo = await serviceProvider.userinfo(token.body.access_token);
      const { sub, ...claims } = userinfo.body;
      assert.match(
        sub,
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
      assert.deepEqual(claims, row.claims);
    });
  }

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L30-L38
  it("Connexion d'un usager - scope anonyme", async () => {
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
      })
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert l'accès aux informations du scope "anonyme"
      scope: "openid",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Alors le fournisseur de service "par défaut" a accès aux informations du scope "anonyme" en provenance du FI "par défaut"
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const { sub, ...claims } = userinfo.body;
    assert.match(
      sub,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    assert.deepEqual(claims, {});
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-scope.feature#L40-L48
  it("Connexion d'un usager - attribut scope inconnu ignoré", async () => {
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
      })
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert l'accès aux informations des scopes "email avec scope inconnu"
      scope: "openid email inconnu",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Alors le fournisseur de service "par défaut" a accès aux informations des scopes "email" en provenance du FI "par défaut"
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const { sub, ...claims } = userinfo.body;
    assert.match(
      sub,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    assert.deepEqual(claims, { email: "test@fia1.fr" });
  });
});
