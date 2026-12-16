import { type Actor, oidcCallbackRequest, Scenario } from "#testing";
import { describe } from "node:test";

const HTML = { "content-type": "text/html; charset=utf-8" };

function continueUpToTheIdentityProvider(I: Actor) {
  I.amOnServiceProvider({});
  I.clickProConnect();
  I.follow("/api/v2/interaction/<uid>");
  I.continueWithEmail("test@fia1.fr");
  I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
    state: "<idp_state>",
  });
}

function callback(query: Record<string, string>) {
  return `/api/v2/oidc-callback?${new URLSearchParams({ ...oidcCallbackRequest, ...query })}`.replace(
    "%3Cidp_state%3E",
    "<idp_state>",
  );
}

describe("GET /api/v2/oidc-callback", () => {
  Scenario("refuse un retour du FI sans state", ({ I }) => {
    continueUpToTheIdentityProvider(I);
    I.fetch(`/api/v2/oidc-callback?code=${oidcCallbackRequest.code}`, {});
    I.seeResponse({ status: 400, headers: HTML });
    I.seeElement({ role: "heading", name: "Accès impossible" });
    I.see("code erreur : Y020026");
  });

  for (const [title, state] of [
    ["refuse un retour du FI avec un state vide", ""],
    ["refuse un retour du FI avec un autre state", oidcCallbackRequest.state],
  ] as const) {
    Scenario(title, ({ I }) => {
      continueUpToTheIdentityProvider(I);
      I.fetch(callback({ state }), {});
      I.seeResponse({ status: 400, headers: HTML });
      I.seeElement({ role: "heading", name: "Accès impossible" });
      I.see("code erreur : Y020026");
    });
  }

  Scenario("refuse un retour du FI sans code", ({ I }) => {
    continueUpToTheIdentityProvider(I);
    I.fetch(
      "/api/v2/oidc-callback?state=<idp_state>&iss=https%3A%2F%2Ffia1-low.docker.dev-franceconnect.fr",
      {},
    );
    I.seeResponse({ status: 400, headers: HTML });
    I.seeElement({ role: "heading", name: "Accès impossible" });
    I.see("code erreur : Y020026");
    I.see('message erreur : "invalid response encountered"');
  });

  for (const [title, code, message] of [
    [
      "refuse un retour du FI avec un code vide",
      "",
      "invalid response encountered",
    ],
    [
      "refuse un retour du FI avec le bon state mais un code inconnu",
      oidcCallbackRequest.code,
      "server responded with an error in the response body",
    ],
  ] as const) {
    Scenario(title, ({ I }) => {
      continueUpToTheIdentityProvider(I);
      I.fetch(
        callback({
          code,
          iss: "https://fia1-low.docker.dev-franceconnect.fr",
          state: "<idp_state>",
        }),
        {},
      );
      I.seeResponse({ status: 400, headers: HTML });
      I.seeElement({ role: "heading", name: "Accès impossible" });
      I.see("code erreur : Y020026");
      I.see(`message erreur : "${message}"`);
    });
  }

  Scenario("affiche l'erreur que le FI renvoie dans error", ({ I }) => {
    continueUpToTheIdentityProvider(I);
    I.fetch(
      "/api/v2/oidc-callback?error=invalid_scope&error_description=your+scopes+are+invalid&state=<idp_state>",
      {},
    );
    I.seeElement({ role: "heading", name: "Accès impossible" });
    I.see("code erreur : Y020032");
    I.see("invalid_scope (your scopes are invalid)");
  });
});
