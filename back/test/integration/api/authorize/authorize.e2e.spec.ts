import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import { serviceProviders } from "#seed/service-providers";
import {
  authorizeRequest,
  callbackParams,
  errorPageCode,
  errorPageMessage,
  linkHref,
  submitForm,
  TestingBench,
} from "#testing";
import { MongoClient } from "mongodb";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import request from "supertest";

const serviceProviderWithIntrospectionAlg = {
  ...serviceProviders.mock_sp1,
  introspection_signed_response_alg: "ES256",
};
const { isXdaEnabled: _, ...serviceProviderWithoutIsXdaEnabled } =
  serviceProviderWithIntrospectionAlg;

describe("GET /api/v2/authorize with a service provider document from mongo", () => {
  for (const row of [
    {
      case: "without isXdaEnabled",
      document: serviceProviderWithoutIsXdaEnabled,
      status: 400,
      errorDescription: "client configuration is invalid: isXdaEnabled",
    },
    {
      case: "with isXdaEnabled",
      document: serviceProviderWithIntrospectionAlg,
      status: 303,
      errorDescription: undefined,
    },
  ]) {
    it(`should answer ${row.status} for a document ${row.case}`, async () => {
      await using bench = await TestingBench.create().start();
      const client = await MongoClient.connect(bench.mongo.getUri());
      await client.db().collection("client").insertOne(row.document);
      await client.close();
      await bench.app.get(ServiceProviderAdapterMongoService).refreshCache();

      const response = await request(bench.app.getHttpServer())
        .get("/api/v2/authorize")
        .query({
          acr_values: "eidas1",
          client_id: serviceProviderWithIntrospectionAlg.key,
          nonce: "nonce-of-at-least-32-characters-long",
          redirect_uri: serviceProviderWithIntrospectionAlg.redirect_uris[0],
          response_type: "code",
          scope: "openid email",
          state: "state-of-at-least-32-characters-long",
        });

      assert.equal(response.status, row.status);
      if (row.errorDescription)
        assert.ok(response.text.includes(row.errorDescription));
    });
  }
});

describe("GET /api/v2/authorize", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L3-L17
    { clientId: "inconnu" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L3-L18
    { clientId: "my-service-provider-deactivated" },
  ]) {
    it(`API authorize - erreur InvalidClient client_id=${row.clientId}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .withServiceProvider({
          ...serviceProviders.mock_sp1,
          active: false,
          key: "my-service-provider-deactivated",
        })
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        // Et que je mets "<clientId>" dans le paramètre "client_id" de la requête
        client_id: row.clientId,
      };
      // Quand je lance la requête
      const response = await bench.get("/api/v2/authorize", authorizeQuery);
      // Alors le statut de la réponse est 400
      assert.equal(response.status, 400);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et le corps de la réponse contient une page web
      assert.ok(response.text.includes("<html"));
      // Et je suis redirigé vers la page erreur technique
      assert.ok(response.text.includes('data-testid="error-section"'));
      // Et le code d'erreur est "oidc-provider-rendered-error:invalid_client"
      assert.equal(
        errorPageCode(response.text),
        "oidc-provider-rendered-error:invalid_client",
      );
      // Et le message d'erreur est "client is invalid"
      assert.equal(errorPageMessage(response.text), "client is invalid");
      // Et le lien retour vers le FS n'est pas affiché dans la page erreur technique
      assert.equal(
        linkHref(response.text, "Réessayer de vous connecter"),
        undefined,
      );
    });
  }

  // Migrated from https://github.com/proconnect-gouv/federation/blob/4e6e810b4164b268b80573a985ee85a1c94e59b1/quality/cypress/integration/api/api-authorize.feature#L20-L29
  it("API authorize - localhost autorisé en integ", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withServiceProvider({
        ...serviceProviders.mock_sp1,
        key: "214f336f-fa6d-463a-818b-c80a3e74cd1c",
        redirect_uris: ["http://localhost:3000/login-callback"],
      })
      .start();
    // Etant donné que je prépare une requête "authorize"
    const authorizeQuery = {
      ...authorizeRequest,
      // Et que je mets "214f336f-fa6d-463a-818b-c80a3e74cd1c" dans le paramètre "client_id" de la requête
      client_id: "214f336f-fa6d-463a-818b-c80a3e74cd1c",
      // Et que je mets "http://localhost:3000/login-callback" dans le paramètre "redirect_uri" de la requête
      redirect_uri: "http://localhost:3000/login-callback",
    };
    // Quand je lance la requête
    const response = await bench.get("/api/v2/authorize", authorizeQuery);
    // Alors le statut de la réponse est 200
    assert.equal(response.status, 200);
    // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
    assert.equal(response.type, "text/html");
    // Et le corps de la réponse contient une page web
    assert.ok(response.text.includes("<html"));
    // Et je suis redirigé vers la page interaction
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
  });

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L31-L42
    { prompt: "login" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L31-L43
    { prompt: "consent" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L31-L44
    { prompt: "login consent" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L31-L45
    { prompt: "consent login" },
  ]) {
    it(`API authorize - Cas nominal prompt=${row.prompt}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        // Et que je mets "<prompt>" dans le paramètre "prompt" de la requête
        prompt: row.prompt,
      };
      // Quand je lance la requête
      const response = await bench.get("/api/v2/authorize", authorizeQuery);
      // Alors le statut de la réponse est 200
      assert.equal(response.status, 200);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et le corps de la réponse contient une page web
      assert.ok(response.text.includes("<html"));
      // Et je suis redirigé vers la page interaction
      assert.ok(
        response.text.includes('data-testid="interaction-connection-button"'),
      );
    });
  }

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L47-L54
    // Et que je retire le paramètre "prompt" de la requête
    {
      query: { prompt: undefined },
      scenario: "API authorize - prompt n'est pas défini",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L73-L80
    // Et je retire le paramètre "nonce" de la requête
    {
      query: { nonce: undefined },
      scenario: "API authorize - Cas nominal sans nonce",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L82-L89
    // Et que je mets "fragment" dans le paramètre "response_mode" de la requête
    {
      query: { response_mode: "fragment" },
      scenario: "API authorize - Cas nominal avec response_mode (ignoré)",
    },
  ]) {
    it(row.scenario, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        ...row.query,
      };
      // Quand je lance la requête
      const response = await bench.get("/api/v2/authorize", authorizeQuery);
      // Alors le statut de la réponse est 200
      assert.equal(response.status, 200);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et le corps de la réponse contient une page web
      assert.ok(response.text.includes("<html"));
      // Et je suis redirigé vers la page interaction
      assert.ok(
        response.text.includes('data-testid="interaction-connection-button"'),
      );
    });
  }

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L56-L69
    {
      prompt: "none",
      error: "login_required",
      errorDescription: "End-User authentication is required",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L56-L70
    {
      prompt: "none login",
      error: "invalid_request",
      errorDescription: "prompt none must only be used alone",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L56-L71
    {
      prompt: "none consent",
      error: "invalid_request",
      errorDescription: "prompt none must only be used alone",
    },
  ]) {
    it(`API authorize - erreur prompt=none sans session (${row.prompt})`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        // Et que je mets "<prompt>" dans le paramètre "prompt" de la requête
        prompt: row.prompt,
      };
      // Et que je configure la requête pour ne pas suivre les redirections
      // Quand je lance la requête
      const response = await bench.agent
        .get("/api/v2/authorize")
        .query(authorizeQuery);
      // Alors le statut de la réponse est 303
      assert.equal(response.status, 303);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et l'entête de la réponse a une propriété "location" contenant l'url de callback du FS avec une erreur
      assert.equal(
        response.headers.location.replace(/=[^&]+/g, "=*"),
        "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback?error=*&error_description=*&state=*&iss=*",
      );
      // Et l'url de callback du FS a un paramètre "error" égal à "<error>"
      assert.equal(
        callbackParams(response.headers.location).get("error"),
        row.error,
      );
      // Et l'url de callback du FS a un paramètre "error_description" égal à "<errorDescription>"
      assert.equal(
        callbackParams(response.headers.location).get("error_description"),
        row.errorDescription,
      );
    });
  }

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L91-L105
    {
      codeChallenge: "",
      error: "invalid_request",
      errorDescription:
        "code_challenge must be provided with code_challenge_method",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L91-L106
    {
      codeChallenge: "Petit code challenge",
      error: "invalid_request",
      errorDescription:
        "code_challenge must be a string with a minimum length of 43 characters",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L91-L107
    {
      codeChallenge: "Code challenge accentué d'au moins 43 caractères",
      error: "invalid_request",
      errorDescription: "code_challenge contains invalid characters",
    },
  ]) {
    it(`API authorize - Erreur ${row.error} avec code_challenge=${row.codeChallenge}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        // Et que je configure la requête pour ne pas suivre les redirections
        // Et que je mets "<codeChallenge>" dans le paramètre "code_challenge" de la requête
        code_challenge: row.codeChallenge,
        // Et que je mets "S256" dans le paramètre "code_challenge_method" de la requête
        code_challenge_method: "S256",
      };
      // Quand je lance la requête
      const response = await bench.agent
        .get("/api/v2/authorize")
        .query(authorizeQuery);
      // Alors le statut de la réponse est 303
      assert.equal(response.status, 303);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et l'entête de la réponse a une propriété "location" contenant l'url de callback du FS avec l'erreur
      assert.equal(
        response.headers.location.replace(/=[^&]+/g, "=*"),
        "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback?error=*&error_description=*&state=*&iss=*",
      );
      // Et l'url de callback du FS a un paramètre "error" égal à "<error>"
      assert.equal(
        callbackParams(response.headers.location).get("error"),
        row.error,
      );
      // Et l'url de callback du FS a un paramètre "error_description" égal à "<errorDescription>"
      assert.equal(
        callbackParams(response.headers.location).get("error_description"),
        row.errorDescription,
      );
    });
  }

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L109-L123
    {
      codeChallengeMethod: "",
      error: "invalid_request",
      errorDescription:
        "plain code_challenge_method fallback disabled, code_challenge_method must be provided",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L109-L124
    {
      codeChallengeMethod: "plain",
      error: "invalid_request",
      errorDescription: "not supported value of code_challenge_method",
    },
  ]) {
    it(`API authorize - Erreur ${row.error} avec code_challenge_method=${row.codeChallengeMethod}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        // Et que je configure la requête pour ne pas suivre les redirections
        // Et que je mets "test_challenge_qui_fait_au_moins_43_caracteres" dans le paramètre "code_challenge" de la requête
        code_challenge: "test_challenge_qui_fait_au_moins_43_caracteres",
        // Et que je mets "<codeChallengeMethod>" dans le paramètre "code_challenge_method" de la requête
        code_challenge_method: row.codeChallengeMethod,
      };
      // Quand je lance la requête
      const response = await bench.agent
        .get("/api/v2/authorize")
        .query(authorizeQuery);
      // Alors le statut de la réponse est 303
      assert.equal(response.status, 303);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et l'entête de la réponse a une propriété "location" contenant l'url de callback du FS avec l'erreur
      assert.equal(
        response.headers.location.replace(/=[^&]+/g, "=*"),
        "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback?error=*&error_description=*&state=*&iss=*",
      );
      // Et l'url de callback du FS a un paramètre "error" égal à "<error>"
      assert.equal(
        callbackParams(response.headers.location).get("error"),
        row.error,
      );
      // Et l'url de callback du FS a un paramètre "error_description" égal à "<errorDescription>"
      assert.equal(
        callbackParams(response.headers.location).get("error_description"),
        row.errorDescription,
      );
    });
  }

  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L126-L139
    {
      responseType: "",
      error: "invalid_request",
      errorDescription: "missing required parameter 'response_type'",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L126-L140
    {
      responseType: "inconnu",
      error: "unsupported_response_type",
      errorDescription: "unsupported response_type requested",
    },
  ]) {
    it(`API authorize - Erreur ${row.error} avec response_type=${row.responseType}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        // Et que je mets "<responseType>" dans le paramètre "response_type" de la requête
        response_type: row.responseType,
      };
      // Et que je configure la requête pour ne pas suivre les redirections
      // Quand je lance la requête
      const response = await bench.agent
        .get("/api/v2/authorize")
        .query(authorizeQuery);
      // Alors le statut de la réponse est 303
      assert.equal(response.status, 303);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et l'entête de la réponse a une propriété "location" contenant l'url de callback du FS avec l'erreur
      assert.equal(
        response.headers.location.replace(/=[^&]+/g, "=*"),
        "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback?error=*&error_description=*&state=*&iss=*",
      );
      // Et l'url de callback du FS a un paramètre "error" égal à "<error>"
      assert.equal(
        callbackParams(response.headers.location).get("error"),
        row.error,
      );
      // Et l'url de callback du FS a un paramètre "error_description" égal à "<errorDescription>"
      assert.equal(
        callbackParams(response.headers.location).get("error_description"),
        row.errorDescription,
      );
    });
  }

  // D'après la spécification si response_type contient token ou id_token,
  // le FI doit renvoyer un fragment dans le cas passant ou lors d'une erreur
  // https://openid.net/specs/oauth-v2-multiple-response-types-1_0-09.html#rfc.section.5
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L145-L158
    { responseType: "id_token" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L145-L159
    { responseType: "id_token token" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L145-L160
    { responseType: "code id_token" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L145-L161
    { responseType: "code token" },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-497/quality/cypress/integration/api/api-authorize.feature#L145-L162
    { responseType: "code token" },
  ]) {
    it(`API authorize - Erreur unsupported_response_type avec response_type=${row.responseType} avec redirection contenant un fragment`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je prépare une requête "authorize"
      const authorizeQuery = {
        ...authorizeRequest,
        // Et que je mets "<responseType>" dans le paramètre "response_type" de la requête
        response_type: row.responseType,
      };
      // Et que je configure la requête pour ne pas suivre les redirections
      // Quand je lance la requête
      const response = await bench.agent
        .get("/api/v2/authorize")
        .query(authorizeQuery);
      // Alors le statut de la réponse est 303
      assert.equal(response.status, 303);
      // Et l'entête de la réponse a une propriété "content-type" contenant "text/html"
      assert.equal(response.type, "text/html");
      // Et l'entête de la réponse a une propriété "location" contenant l'url de callback du FS avec l'erreur (fragment)
      assert.equal(
        response.headers.location.replace(/=[^&]+/g, "=*"),
        "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback#error=*&error_description=*&state=*&iss=*",
      );
      // Et l'url de callback du FS a un paramètre "error" égal à "unsupported_response_type"
      assert.equal(
        callbackParams(response.headers.location).get("error"),
        "unsupported_response_type",
      );
      // Et l'url de callback du FS a un paramètre "error_description" égal à "unsupported response_type requested"
      assert.equal(
        callbackParams(response.headers.location).get("error_description"),
        "unsupported response_type requested",
      );
    });
  }
});

describe("POST /api/v2/authorize", () => {
  it("API authorize - Cas nominal en POST", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const response = await submitForm({
      agent: bench.agent,
      body: authorizeRequest,
      path: "/api/v2/authorize",
    });
    assert.equal(response.status, 200);
    assert.equal(response.type, "text/html");
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
  });
});
