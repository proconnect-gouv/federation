import { Scenario } from "#testing";
import { describe } from "node:test";

describe("FI en erreur", () => {
  Scenario(
    "la découverte du FI en erreur serveur affiche l'erreur Y020031",
    {
      bench: (bench) =>
        bench.withIdentityProviderResponses({
          "openid-configuration": () =>
            new Response("<html>503 Service Unavailable</html>", {
              headers: { "content-type": "text/html" },
              status: 503,
            }),
        }),
    },
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.seeResponse({ status: 502 });
      I.see("code erreur : Y020031");
      I.see("unexpected HTTP response status code");
    },
  );

  Scenario(
    "un FI injoignable affiche l'erreur Y020031",
    {
      bench: (bench) =>
        bench.withIdentityProviderResponses({
          "openid-configuration": () => {
            throw new TypeError("fetch failed");
          },
        }),
    },
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.seeResponse({ status: 502 });
      I.see("code erreur : Y020031");
      I.see("fetch failed");
    },
  );
});
