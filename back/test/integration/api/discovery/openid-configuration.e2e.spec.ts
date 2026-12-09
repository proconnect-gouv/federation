import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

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
      Object.fromEntries(
        Object.entries(response.body).map(([key, value]) => [
          key,
          Array.isArray(value) &&
          value.every((item) => typeof item === "string")
            ? "string[]"
            : value === ""
              ? "empty string"
              : typeof value,
        ]),
      ),
      {
        acr_values_supported: "string[]",
        authorization_endpoint: "string",
        claims_parameter_supported: "boolean",
        claims_supported: "string[]",
        code_challenge_methods_supported: "string[]",
        end_session_endpoint: "string",
        grant_types_supported: "string[]",
        id_token_signing_alg_values_supported: "string[]",
        introspection_endpoint: "string",
        introspection_signing_alg_values_supported: "string[]",
        introspection_encryption_alg_values_supported: "string[]",
        introspection_encryption_enc_values_supported: "string[]",
        issuer: "string",
        jwks_uri: "string",
        authorization_response_iss_parameter_supported: "boolean",
        response_modes_supported: "string[]",
        response_types_supported: "string[]",
        scopes_supported: "string[]",
        subject_types_supported: "string[]",
        token_endpoint_auth_methods_supported: "string[]",
        token_endpoint_auth_signing_alg_values_supported: "string[]",
        token_endpoint: "string",
        request_object_signing_alg_values_supported: "string[]",
        request_parameter_supported: "boolean",
        request_uri_parameter_supported: "boolean",
        require_request_uri_registration: "boolean",
        userinfo_endpoint: "string",
        userinfo_signing_alg_values_supported: "string[]",
        revocation_endpoint: "string",
        claim_types_supported: "string[]",
        id_token_encryption_alg_values_supported: "string[]",
        id_token_encryption_enc_values_supported: "string[]",
        userinfo_encryption_alg_values_supported: "string[]",
        userinfo_encryption_enc_values_supported: "string[]",
        request_object_encryption_alg_values_supported: "string[]",
        request_object_encryption_enc_values_supported: "string[]",
      },
    );
    // Et "acr_values_supported" contient uniquement "eidas0 eidas0-mfa eidas1 eidas1-mfa eidas2 eidas3 https://proconnect.gouv.fr/assurance/certification-dirigeant" dans la configuration openid
    assert.deepEqual(response.body.acr_values_supported, [
      "eidas0",
      "eidas0-mfa",
      "eidas1",
      "eidas1-mfa",
      "eidas2",
      "eidas3",
      "https://proconnect.gouv.fr/assurance/certification-dirigeant",
    ]);
    // Et "scopes_supported" contient "openid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt" dans la configuration openid
    assert.deepEqual(
      [
        "openid",
        "given_name",
        "usual_name",
        "email",
        "siren",
        "siret",
        "organizational_unit",
        "belonging_population",
        "phone",
        "chorusdt",
      ].filter((value) => !response.body.scopes_supported.includes(value)),
      [],
    );
    // Et "scopes_supported" ne contient pas "offline_access" dans la configuration openid
    assert.deepEqual(
      ["offline_access"].filter((value) =>
        response.body.scopes_supported.includes(value),
      ),
      [],
    );
    // Et "claims_supported" contient "sub amr uid given_name email phone_number organizational_unit siren siret usual_name belonging_population chorusdt:matricule chorusdt:societe chorusdt:societe idp_id idp_acr acr sid auth_time iss" dans la configuration openid
    assert.deepEqual(
      [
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
        "chorusdt:societe",
        "idp_id",
        "idp_acr",
        "acr",
        "sid",
        "auth_time",
        "iss",
      ].filter((value) => !response.body.claims_supported.includes(value)),
      [],
    );
    // Et "id_token_signing_alg_values_supported" contient uniquement "HS256 ES256 RS256" dans la configuration openid
    assert.deepEqual(response.body.id_token_signing_alg_values_supported, [
      "HS256",
      "ES256",
      "RS256",
    ]);
    // Et "userinfo_signing_alg_values_supported" contient uniquement "HS256 ES256 RS256" dans la configuration openid
    assert.deepEqual(response.body.userinfo_signing_alg_values_supported, [
      "HS256",
      "ES256",
      "RS256",
    ]);
  });
});
