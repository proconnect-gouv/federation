import { Scenario } from "#testing";
import { describe } from "node:test";

const serverError = () =>
  new Response("<html>503 Service Unavailable</html>", {
    headers: { "content-type": "text/html" },
    status: 503,
  });

const unreachable = (): Response => {
  throw new TypeError("fetch failed");
};

describe("FI en erreur", () => {
  Scenario(
    "une erreur du FI sans description affiche son code d'erreur",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
        state: "<idp_state>",
      });
      I.fetch("/api/v2/oidc-callback?error=access_denied&state=<idp_state>");
      I.seeResponse({ status: 502 });
      I.see("code erreur : Y020032");
      I.see('message erreur : "access_denied"');
    },
  );

  for (const [endpoint, failure, respond, status, code, message] of [
    [
      "token",
      "en erreur serveur",
      serverError,
      400,
      "Y020026",
      "unexpected HTTP response status code",
    ],
    [
      "userinfo",
      "en erreur serveur",
      serverError,
      502,
      "Y020027",
      "unexpected HTTP response status code",
    ],
    ["userinfo", "injoignable", unreachable, 502, "Y020027", "fetch failed"],
  ] as const) {
    Scenario(
      `l'endpoint ${endpoint} du FI ${failure} affiche l'erreur ${code}`,
      {
        bench: (bench) =>
          bench.withIdentityProviderResponses({ [endpoint]: respond }),
      },
      ({ I }) => {
        I.amOnServiceProvider({});
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("test@fia1.fr");
        I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
        I.authenticateAtIdentityProvider({ acr: "eidas1" });
        I.seeResponse({ status });
        I.see(`code erreur : ${code}`);
        I.see(`message erreur : "${message}"`);
      },
    );
  }

  Scenario(
    "un id_token au claim amr mal formé affiche l'erreur de validation Y020030",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({
        acr: "eidas1",
        idTokenClaims: { amr: "pwd" },
      });
      I.seeResponse({ status: 500 });
      I.see("code erreur : Y020030");
    },
  );
});
