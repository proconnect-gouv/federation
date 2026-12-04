import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  serviceProviders,
  serviceProvidersClientSecret,
} from "#seed/service-providers";
import { agents, TestingBench } from "#testing";

describe("POST /token", () => {
  for (const { expected, given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L5-L15
    {
      expected: { acr: "eidas1" },
      given: {
        claims: '{"id_token":{"acr":{"essential":true,"value":"eidas1"}}}',
        identityProvider: "mock_idp1",
        idpAcr: "eidas1",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L5-L16
    {
      expected: { acr: "eidas2" },
      given: {
        claims: '{"id_token":{"acr":{"essential":true,"value":"eidas2"}}}',
        identityProvider: "mock_idp1",
        idpAcr: "eidas2",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L5-L17
    {
      expected: { acr: "eidas3" },
      given: {
        claims: '{"id_token":{"acr":{"essential":true,"value":"eidas3"}}}',
        identityProvider: "mock_idp1",
        idpAcr: "eidas3",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L49-L60
    {
      expected: { acr: "eidas1" },
      given: {
        acr_values: "eidas1",
        identityProvider: "mock_idp1",
        idpAcr: "eidas1",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L49-L61
    {
      expected: { acr: "eidas1" },
      given: {
        acr_values: "inconnu",
        identityProvider: "mock_idp1",
        idpAcr: "eidas1",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L49-L62
    {
      expected: { acr: "eidas2" },
      given: {
        acr_values: "eidas2 eidas3",
        identityProvider: "mock_idp1",
        idpAcr: "eidas2",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L49-L63
    {
      expected: { acr: "eidas3" },
      given: {
        acr_values: "inconnu eidas3",
        identityProvider: "mock_idp1",
        idpAcr: "eidas3",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L65-L73
    {
      expected: { acr: "eidas3" },
      given: {
        acr_values: "eidas1",
        identityProvider: "mock_idp1",
        idpAcr: "eidas3",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L75-L83
    {
      expected: { acr: "eidas1" },
      given: {
        acr_values: "eidas1",
        identityProvider: "mock_idp1",
        idpAcr: "inconnu",
      },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-acr.feature#L94-L103
    {
      expected: { acr: "eidas1-mfa" },
      given: {
        claims:
          '{"id_token":{"acr":{"essential":true,"values":["eidas0-mfa","eidas1-mfa","eidas2","eidas3"]}}}',
        email: "test@fia2.fr",
        identityProvider: "mock_idp2",
        idpAcr: "eidas1-mfa",
      },
    },
  ] as const) {
    it(`should issue an id_token with acr ${expected.acr} when the service provider sends ${given.acr_values ? `acr_values ${given.acr_values}` : `claims ${given.claims}`} and the identity provider grants ${given.idpAcr}`, async () => {
      await using bench = await TestingBench.createTestBench();
      bench.identityProviders[given.identityProvider]({
        account: agents.jean,
        acr: given.idpAcr,
      });

      const { resume } = await bench.serviceProviders
        .mock_sp2({ acr_values: given.acr_values, claims: given.claims })
        .signIn({ email: given.email });

      const response = await bench.request
        .post("/token")
        .type("form")
        .send({
          client_id: serviceProviders.mock_sp2.key,
          client_secret: serviceProvidersClientSecret,
          code: new URL(resume.headers.location).searchParams.get("code"),
          grant_type: "authorization_code",
          redirect_uri: serviceProviders.mock_sp2.redirect_uris[0],
        });

      assert.deepStrictEqual(
        {
          acr: JSON.parse(
            Buffer.from(
              response.body.id_token.split(".")[1],
              "base64url",
            ).toString(),
          ).acr,
          status: response.status,
        },
        { acr: expected.acr, status: 200 },
      );
    });
  }
});
