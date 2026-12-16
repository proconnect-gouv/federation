import { type Actor, jwtPayload, MOCK_SP_QUERY, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

function seeAuthTimeIsANumber(I: Actor) {
  I.seeResponse({ status: 200 });
  it("donne au FS un auth_time numérique", () => {
    assert.equal(
      typeof jwtPayload(I.response.body.id_token).auth_time,
      "number",
    );
  });
}

describe("Paramètre prompt", () => {
  Scenario(
    "prompt=none sur un second FS connecte l'usager déjà connecté sans erreur",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });

      I.amOnServiceProvider({ prompt: "none" }, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.returnToServiceProvider();
      I.seeResponse({
        status: 200,
        body: { access_token: "<second_access_token>" },
      });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <second_access_token>" },
      });
      I.seeResponse({ status: 200 });
    },
  );

  for (const [prompt, error, error_description] of [
    ["none", "login_required", "End-User authentication is required"],
    ["select_account", "invalid_request", "unsupported prompt value requested"],
  ]) {
    Scenario(
      `prompt=${prompt} sans session renvoie ${error} au FS`,
      ({ I }) => {
        I.amOnServiceProvider({ prompt });
        I.clickProConnect();
        I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
          error,
          error_description,
        });
      },
    );
  }

  Scenario(
    "sans prompt, GET authorize donne au FS l'auth_time de l'authentification",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      seeAuthTimeIsANumber(I);
    },
  );

  Scenario(
    "sans prompt, POST authorize donne au FS l'auth_time de l'authentification",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.fetch("/api/v2/authorize", {
        method: "POST",
        body: new URLSearchParams({
          ...MOCK_SP_QUERY,
          claims: JSON.stringify(MOCK_SP_QUERY.claims),
        }),
      });
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      seeAuthTimeIsANumber(I);
    },
  );
});
