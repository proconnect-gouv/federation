import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { identityProviders } from "#seed/identity-providers";
import {
  serviceProviders,
  serviceProvidersClientSecret,
} from "#seed/service-providers";
import { agents, patterns, TestingBench } from "#testing";

describe("GET /userinfo", () => {
  const { key, redirect_uris } = serviceProviders.mock_sp1;
  const acr = "eidas1";
  const account = {
    ...agents.jean,
    belonging_population: "agent",
    "chorusdt:matricule": "USER_AGC",
    "chorusdt:societe": "CHT",
    email: "test@fia1.fr",
    organizational_unit: "comptabilite",
    phone_number: "+49 000 000000",
    siren: "213401268",
  };
  const mandatory = {
    email: account.email,
    given_name: account.given_name,
    uid: account.uid,
    usual_name: account.usual_name,
  };

  for (const { description, identity, scope } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L16
    {
      description: "all scopes",
      identity: {
        ...mandatory,
        belonging_population: account.belonging_population,
        "chorusdt:matricule": account["chorusdt:matricule"],
        "chorusdt:societe": account["chorusdt:societe"],
        custom: {},
        idp_acr: acr,
        idp_id: identityProviders.mock_idp1.uid,
        organization_label: "Commune de clamart - Mairie",
        organizational_unit: account.organizational_unit,
        phone_number: account.phone_number,
        roles: ["agent_public", "agent_public_territorial"],
        siren: account.siren,
        siret: account.siret,
      },
      scope:
        "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt idp_id idp_acr custom roles organization_label",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L21
    {
      description: "the mandatory scopes",
      identity: mandatory,
      scope: "openid uid given_name usual_name email",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L22
    {
      description: "the mandatory scopes and siren/siret",
      identity: { ...mandatory, siren: account.siren, siret: account.siret },
      scope: "openid uid given_name usual_name email siren siret",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L23
    {
      description: "the mandatory scopes and organizational_unit/phone",
      identity: {
        ...mandatory,
        organizational_unit: account.organizational_unit,
        phone_number: account.phone_number,
      },
      scope: "openid uid given_name usual_name email organizational_unit phone",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L24
    {
      description: "the mandatory scopes and belonging_population",
      identity: {
        ...mandatory,
        belonging_population: account.belonging_population,
      },
      scope: "openid uid given_name usual_name email belonging_population",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L25
    {
      description: "the mandatory scopes and idp_id",
      identity: { ...mandatory, idp_id: identityProviders.mock_idp1.uid },
      scope: "openid uid given_name usual_name email idp_id",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L26
    {
      description: "the mandatory scopes and idp_acr",
      identity: { ...mandatory, idp_acr: acr },
      scope: "openid uid given_name usual_name email idp_acr",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L27
    {
      description: "the email scope",
      identity: { email: account.email },
      scope: "openid email",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L5-L28
    {
      description: "the chorusdt scope",
      identity: {
        "chorusdt:matricule": account["chorusdt:matricule"],
        "chorusdt:societe": account["chorusdt:societe"],
      },
      scope: "openid chorusdt",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L31-L38
    { description: "the openid scope", identity: {}, scope: "openid" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-scope.feature#L41-L48
    {
      description: "the email scope and an unknown scope",
      identity: { email: account.email },
      scope: "openid email inconnu",
    },
  ]) {
    it(`should give the service provider only the identity of the agent ${account.email} covered by ${description} once signed in with fia1-low`, async () => {
      await using bench = await TestingBench.createTestBench();
      bench.identityProviders.mock_idp1({ account, acr });
      const { resume } = await bench.serviceProviders
        .mock_sp1({ scope })
        .signIn({ email: account.email });
      const token = await bench.request
        .post("/token")
        .type("form")
        .send({
          client_id: key,
          client_secret: serviceProvidersClientSecret,
          code: new URL(resume.headers.location).searchParams.get("code"),
          grant_type: "authorization_code",
          redirect_uri: redirect_uris[0],
        });

      const response = await bench.request
        .get("/userinfo")
        .set("Authorization", `Bearer ${token.body.access_token}`);

      const { sub, ...body } = response.body;
      assert.deepStrictEqual(
        {
          contentType: response.headers["content-type"],
          identity: body,
          status: response.status,
        },
        {
          contentType: "application/json; charset=utf-8",
          identity,
          status: 200,
        },
      );
      assert.match(sub, patterns.uuid);
    });
  }
});
