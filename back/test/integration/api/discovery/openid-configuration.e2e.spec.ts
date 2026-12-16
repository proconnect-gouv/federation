import { buildOpenidConfiguration } from "#src/maintenance/openid-configuration";
import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import TEST_CONFIG from "../../../../apps/core-fca-low/.mocks/config";

const ISSUER = "https://core-fca-low.docker.dev-franceconnect.fr/api/v2";

const servedOn = (text: string, issuer: string) =>
  JSON.parse(text.replace(/http:\/\/[^/"]+\/api\/v2/g, issuer));

const OPENID_CONFIGURATION = {
  acr_values_supported: [
    "eidas0",
    "eidas0-mfa",
    "eidas1",
    "eidas1-mfa",
    "eidas2",
    "eidas3",
    "https://proconnect.gouv.fr/assurance/certification-dirigeant",
  ],
  authorization_endpoint: `${ISSUER}/authorize`,
  claims_parameter_supported: true,
  claims_supported: [
    "sub",
    "amr",
    "uid",
    "given_name",
    "email",
    "phone_number",
    "organizational_unit",
    "siren",
    "siret",
    "usual_name",
    "belonging_population",
    "chorusdt:matricule",
    "chorusdt:societe",
    "idp_id",
    "idp_acr",
    "roles",
    "organization_label",
    "groups",
    "custom",
    "lasuite_visio",
    "lasuite_visio:rooms:create",
    "lasuite_visio:rooms:list",
    "lasuite_visio:rooms:retrieve",
    "lasuite_visio:rooms:update",
    "lasuite_visio:rooms:delete",
    "acr",
    "sid",
    "auth_time",
    "iss",
  ],
  code_challenge_methods_supported: ["S256"],
  end_session_endpoint: `${ISSUER}/session/end`,
  grant_types_supported: ["authorization_code", "refresh_token"],
  issuer: ISSUER,
  jwks_uri: `${ISSUER}/jwks`,
  authorization_response_iss_parameter_supported: true,
  response_modes_supported: ["form_post", "fragment", "query"],
  response_types_supported: ["code"],
  scopes_supported: [
    "openid",
    "amr",
    "uid",
    "given_name",
    "email",
    "phone",
    "organizational_unit",
    "siren",
    "siret",
    "usual_name",
    "belonging_population",
    "chorusdt",
    "idp_id",
    "idp_acr",
    "roles",
    "organization_label",
    "groups",
    "custom",
    "lasuite_visio",
    "lasuite_visio:rooms:create",
    "lasuite_visio:rooms:list",
    "lasuite_visio:rooms:retrieve",
    "lasuite_visio:rooms:update",
    "lasuite_visio:rooms:delete",
  ],
  subject_types_supported: ["public"],
  token_endpoint_auth_methods_supported: [
    "client_secret_post",
    "private_key_jwt",
  ],
  token_endpoint_auth_signing_alg_values_supported: ["ES256", "RS256"],
  token_endpoint: `${ISSUER}/token`,
  id_token_signing_alg_values_supported: ["HS256", "ES256", "RS256"],
  id_token_encryption_alg_values_supported: ["ECDH-ES", "RSA-OAEP"],
  id_token_encryption_enc_values_supported: ["A256GCM"],
  request_parameter_supported: false,
  request_uri_parameter_supported: true,
  request_object_signing_alg_values_supported: ["ES256", "RS256", "HS256"],
  require_request_uri_registration: true,
  request_object_encryption_alg_values_supported: [],
  request_object_encryption_enc_values_supported: ["A256GCM"],
  userinfo_endpoint: `${ISSUER}/userinfo`,
  userinfo_signing_alg_values_supported: ["HS256", "ES256", "RS256"],
  userinfo_encryption_alg_values_supported: ["ECDH-ES", "RSA-OAEP"],
  userinfo_encryption_enc_values_supported: ["A256GCM"],
  introspection_endpoint: `${ISSUER}/token/introspection`,
  introspection_signing_alg_values_supported: ["HS256", "ES256", "RS256"],
  introspection_encryption_alg_values_supported: ["ECDH-ES", "RSA-OAEP"],
  introspection_encryption_enc_values_supported: ["A256GCM"],
  revocation_endpoint: `${ISSUER}/token/revocation`,
  claim_types_supported: ["normal"],
};

describe("GET /api/v2/.well-known/openid-configuration", () => {
  Scenario("publie la configuration openid de ProConnect", ({ I }) => {
    I.fetch("/api/v2/.well-known/openid-configuration", {});
    I.seeResponse({
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": null,
      },
    });
    it("décrit exactement ces endpoints et capacités", () => {
      assert.deepEqual(servedOn(I.response.text, ISSUER), OPENID_CONFIGURATION);
    });
  });

  for (const forwardedHost of [
    "example.org",
    "core-fca-low.docker.dev-franceconnect.fr",
  ]) {
    Scenario(
      `construit les endpoints sur l'origine publique quand X-Forwarded-Host vaut ${forwardedHost}`,
      ({ I }) => {
        I.fetch("/api/v2/.well-known/openid-configuration", {
          headers: {
            host: "core-fca-low.docker.dev-franceconnect.fr",
            "x-forwarded-host": forwardedHost,
            "x-forwarded-proto": "https",
          },
        });
        I.seeResponse({
          status: 200,
          body: {
            issuer: ISSUER,
            authorization_endpoint: `${ISSUER}/authorize`,
            end_session_endpoint: `${ISSUER}/session/end`,
            introspection_endpoint: `${ISSUER}/token/introspection`,
            jwks_uri: `${ISSUER}/jwks`,
            revocation_endpoint: `${ISSUER}/token/revocation`,
            token_endpoint: `${ISSUER}/token`,
            userinfo_endpoint: `${ISSUER}/userinfo`,
          },
        });
      },
    );
  }
});

describe("maintenance openid-configuration", () => {
  Scenario(
    "le document de maintenance est celui que sert oidc-provider",
    ({ I }) => {
      const { issuer } = TEST_CONFIG.OidcProvider;
      I.fetch("/api/v2/.well-known/openid-configuration", {});
      it("les deux documents sont identiques", () => {
        assert.deepEqual(
          servedOn(I.response.text, issuer),
          buildOpenidConfiguration(issuer),
        );
      });
    },
  );
});
