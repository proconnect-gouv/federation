import { buildOpenidConfiguration } from "#src/maintenance/openid-configuration";
import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import request from "supertest";

import TEST_CONFIG from "../../../../apps/core-fca-low/.mocks/config";

const ISSUER = "https://core-fca-low.docker.dev-franceconnect.fr/api/v2";

describe("GET /api/v2/.well-known/openid-configuration", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-discovery.feature#L5-L17
  it("API discovery - fca-low", async () => {
    await using bench = await TestingBench.create().start();
    // Etant donné que je prépare une requête "discovery"
    // Quand je lance la requête
    const response = await bench.get(
      "/api/v2/.well-known/openid-configuration",
    );
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et l'entête de la réponse a une propriété "content-type" contenant "application/json"
    assert.equal(response.type, "application/json");
    // Et l'entête de la réponse n'a pas de propriété "set-cookie"
    assert.equal(response.headers["set-cookie"], undefined);
    // Et le corps de la réponse contient une configuration openid
    assert.deepEqual(
      JSON.parse(response.text.replace(/http:\/\/[^/"]+\/api\/v2/g, ISSUER)),
      {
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
        request_object_signing_alg_values_supported: [
          "ES256",
          "RS256",
          "HS256",
        ],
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
      },
    );
  });

  for (const row of [
    {
      forwardedHost: "example.org",
      expectedOrigin: "https://core-fca-low.docker.dev-franceconnect.fr",
    },
    {
      forwardedHost: "core-fca-low.docker.dev-franceconnect.fr",
      expectedOrigin: "https://core-fca-low.docker.dev-franceconnect.fr",
    },
  ]) {
    it(`should build endpoints on ${row.expectedOrigin} when X-Forwarded-Host is ${row.forwardedHost}`, async () => {
      await using bench = await TestingBench.create().start();

      const response = await request(bench.app.getHttpServer())
        .get("/api/v2/.well-known/openid-configuration")
        .set("Host", "core-fca-low.docker.dev-franceconnect.fr")
        .set("X-Forwarded-Proto", "https")
        .set("X-Forwarded-Host", row.forwardedHost);

      assert.equal(response.status, 200);
      const urls = Object.entries(response.body).filter(
        ([key]) =>
          key === "issuer" || key.endsWith("_endpoint") || key === "jwks_uri",
      );
      assert.ok(urls.length > 3);
      urls.forEach(([key, url]) => {
        assert.deepEqual(
          [key, new URL(url as string).origin],
          [key, row.expectedOrigin],
        );
      });
    });
  }
});

// Guards against drift between the static maintenance discovery document and
// the one served by `oidc-provider` (new scope, claim, acr…).
describe("maintenance openid-configuration", () => {
  it("matches the discovery document served by oidc-provider", async () => {
    const { issuer } = TEST_CONFIG.OidcProvider;
    await using bench = await TestingBench.create().start();

    const { text } = await bench.get(
      "/api/v2/.well-known/openid-configuration",
    );
    // The test bench serves endpoints on its ephemeral local origin.
    const served = JSON.parse(
      text.replace(/http:\/\/[^/"]+\/api\/v2/g, issuer),
    );

    assert.deepEqual(served, buildOpenidConfiguration(issuer));
  });
});
