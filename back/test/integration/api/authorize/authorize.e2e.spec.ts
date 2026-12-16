import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import { serviceProviders } from "#seed/service-providers";
import { authorizeRequest, callbackParams, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SP_CALLBACK =
  "https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback";
const HTML = { "content-type": "text/html; charset=utf-8" };

function authorize(query: Record<string, string> = {}) {
  return `/api/v2/authorize?${new URLSearchParams({ ...authorizeRequest, ...query })}`;
}

describe("GET /api/v2/authorize with a service provider document from mongo", () => {
  Scenario(
    "refuse un FS enregistré sans isXdaEnabled",
    ({ I, bench, mongo }) => {
      const { isXdaEnabled: _, ...withoutIsXdaEnabled } =
        serviceProviders.mock_sp1;
      it("le FS est enregistré en base", async () => {
        await mongo.collection("client").insertOne({
          ...withoutIsXdaEnabled,
          introspection_signed_response_alg: "ES256",
          key: "sp-from-mongo",
        });
        await bench.app.get(ServiceProviderAdapterMongoService).refreshCache();
      });
      I.fetch(
        authorize({
          client_id: "sp-from-mongo",
          redirect_uri: serviceProviders.mock_sp1.redirect_uris[0],
          scope: "openid email",
        }),
        {},
      );
      I.seeResponse({ status: 400 });
      I.see("client configuration is invalid: isXdaEnabled");
    },
  );

  Scenario(
    "accepte un FS enregistré avec isXdaEnabled",
    ({ I, bench, mongo }) => {
      it("le FS est enregistré en base", async () => {
        await mongo.collection("client").insertOne({
          ...serviceProviders.mock_sp1,
          introspection_signed_response_alg: "ES256",
          key: "sp-from-mongo",
        });
        await bench.app.get(ServiceProviderAdapterMongoService).refreshCache();
      });
      I.fetch(
        authorize({
          client_id: "sp-from-mongo",
          redirect_uri: serviceProviders.mock_sp1.redirect_uris[0],
          scope: "openid email",
        }),
        {},
      );
      I.seeResponse({ status: 303 });
    },
  );
});

describe("GET /api/v2/authorize", () => {
  for (const clientId of ["inconnu", "my-service-provider-deactivated"]) {
    Scenario(
      `refuse le client_id ${clientId} sur une page d'erreur sans retour au FS`,
      {
        bench: (bench) =>
          bench.withServiceProvider({
            ...serviceProviders.mock_sp1,
            active: false,
            key: "my-service-provider-deactivated",
          }),
      },
      ({ I }) => {
        I.fetch(authorize({ client_id: clientId }), {});
        I.seeResponse({ status: 400, headers: HTML });
        I.see("code erreur : oidc-provider-rendered-error:invalid_client");
        I.see('message erreur : "client is invalid"');
        I.dontSee("Réessayer de vous connecter");
      },
    );
  }

  Scenario(
    "accepte une redirect_uri localhost en intégration",
    {
      bench: (bench) =>
        bench.withServiceProvider({
          ...serviceProviders.mock_sp1,
          key: "214f336f-fa6d-463a-818b-c80a3e74cd1c",
          redirect_uris: ["http://localhost:3000/login-callback"],
        }),
    },
    ({ I }) => {
      I.fetch(
        authorize({
          client_id: "214f336f-fa6d-463a-818b-c80a3e74cd1c",
          redirect_uri: "http://localhost:3000/login-callback",
        }),
        {},
      );
      I.follow("/api/v2/interaction/<uid>");
      I.seeResponse({ status: 200, headers: HTML });
      I.seeElement({ role: "button", name: "Continuer" });
    },
  );

  for (const [title, field, value] of [
    ["mène à la page interaction avec prompt=login", "prompt", "login"],
    ["mène à la page interaction avec prompt=consent", "prompt", "consent"],
    [
      "mène à la page interaction avec prompt=login consent",
      "prompt",
      "login consent",
    ],
    [
      "mène à la page interaction avec prompt=consent login",
      "prompt",
      "consent login",
    ],
    [
      "mène à la page interaction en ignorant response_mode=fragment",
      "response_mode",
      "fragment",
    ],
  ] as const) {
    Scenario(title, ({ I }) => {
      I.fetch(authorize({ [field]: value }), {});
      I.follow("/api/v2/interaction/<uid>");
      I.seeResponse({ status: 200, headers: HTML });
      I.seeElement({ role: "button", name: "Continuer" });
    });
  }

  Scenario("mène à la page interaction sans prompt", ({ I }) => {
    const { prompt: _, ...withoutPrompt } = authorizeRequest;
    I.fetch(`/api/v2/authorize?${new URLSearchParams(withoutPrompt)}`, {});
    I.follow("/api/v2/interaction/<uid>");
    I.seeResponse({ status: 200, headers: HTML });
    I.seeElement({ role: "button", name: "Continuer" });
  });

  Scenario("mène à la page interaction sans nonce", ({ I }) => {
    const { nonce: _, ...withoutNonce } = authorizeRequest;
    I.fetch(`/api/v2/authorize?${new URLSearchParams(withoutNonce)}`, {});
    I.follow("/api/v2/interaction/<uid>");
    I.seeResponse({ status: 200, headers: HTML });
    I.seeElement({ role: "button", name: "Continuer" });
  });

  for (const [title, query, error, description] of [
    [
      "renvoie login_required au FS pour prompt=none sans session",
      { prompt: "none" },
      "login_required",
      "End-User authentication is required",
    ],
    [
      "renvoie invalid_request au FS pour prompt=none login",
      { prompt: "none login" },
      "invalid_request",
      "prompt none must only be used alone",
    ],
    [
      "renvoie invalid_request au FS pour prompt=none consent",
      { prompt: "none consent" },
      "invalid_request",
      "prompt none must only be used alone",
    ],
    [
      "renvoie invalid_request au FS pour un code_challenge vide",
      { code_challenge: "", code_challenge_method: "S256" },
      "invalid_request",
      "code_challenge must be provided with code_challenge_method",
    ],
    [
      "renvoie invalid_request au FS pour un code_challenge trop court",
      { code_challenge: "Petit code challenge", code_challenge_method: "S256" },
      "invalid_request",
      "code_challenge must be a string with a minimum length of 43 characters",
    ],
    [
      "renvoie invalid_request au FS pour un code_challenge accentué",
      {
        code_challenge: "Code challenge accentué d'au moins 43 caractères",
        code_challenge_method: "S256",
      },
      "invalid_request",
      "code_challenge contains invalid characters",
    ],
    [
      "renvoie invalid_request au FS pour un code_challenge_method vide",
      {
        code_challenge: "test_challenge_qui_fait_au_moins_43_caracteres",
        code_challenge_method: "",
      },
      "invalid_request",
      "plain code_challenge_method fallback disabled, code_challenge_method must be provided",
    ],
    [
      "renvoie invalid_request au FS pour code_challenge_method=plain",
      {
        code_challenge: "test_challenge_qui_fait_au_moins_43_caracteres",
        code_challenge_method: "plain",
      },
      "invalid_request",
      "not supported value of code_challenge_method",
    ],
    [
      "renvoie invalid_request au FS pour un response_type vide",
      { response_type: "" },
      "invalid_request",
      "missing required parameter 'response_type'",
    ],
    [
      "renvoie unsupported_response_type au FS pour response_type=inconnu",
      { response_type: "inconnu" },
      "unsupported_response_type",
      "unsupported response_type requested",
    ],
  ] as const) {
    Scenario(title, ({ I }) => {
      I.fetch(authorize(query), {});
      I.seeResponse({ status: 303, headers: HTML });
      I.follow(SP_CALLBACK, {
        error,
        error_description: description,
        iss: "<iss>",
        state: "<state>",
      });
      it("ne renvoie au FS que error, error_description, state et iss", () => {
        assert.equal(
          I.url.replace(/=[^&]+/g, "=*"),
          `${SP_CALLBACK}?error=*&error_description=*&state=*&iss=*`,
        );
      });
    });
  }

  for (const responseType of [
    "id_token",
    "id_token token",
    "code id_token",
    "code token",
  ]) {
    Scenario(
      `renvoie unsupported_response_type au FS dans un fragment pour response_type=${responseType}`,
      ({ I }) => {
        I.fetch(authorize({ response_type: responseType }), {});
        I.seeResponse({ status: 303, headers: HTML });
        it("redirige vers le FS avec l'erreur dans le fragment", () => {
          const { location } = I.response.headers;
          assert.equal(
            location.replace(/=[^&]+/g, "=*"),
            `${SP_CALLBACK}#error=*&error_description=*&state=*&iss=*`,
          );
          const params = callbackParams(location);
          assert.equal(params.get("error"), "unsupported_response_type");
          assert.equal(
            params.get("error_description"),
            "unsupported response_type requested",
          );
        });
      },
    );
  }
});

describe("POST /api/v2/authorize", () => {
  Scenario("mène à la page interaction en POST", ({ I }) => {
    I.fetch("/api/v2/authorize", {
      method: "POST",
      body: new URLSearchParams(authorizeRequest),
    });
    I.follow("/api/v2/interaction/<uid>");
    I.seeResponse({ status: 200, headers: HTML });
    I.seeElement({ role: "button", name: "Continuer" });
  });
});
