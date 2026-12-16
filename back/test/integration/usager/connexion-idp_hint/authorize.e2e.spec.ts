import { identityProviders } from "#seed/identity-providers";
import { Scenario } from "#testing";
import { describe } from "node:test";

const fournisseurAuDocumentInvalide = {
  ...identityProviders.mock_idp1,
  endSessionURL: "fia1-low.docker.dev-franceconnect.fr/user/session/end",
  name: "fia-url-de-deconnexion-sans-schema",
  uid: "fia-url-de-deconnexion-sans-schema",
};

describe("idp_hint du FS", () => {
  Scenario("un idp_hint valide mène directement au FI désigné", ({ I }) => {
    I.amOnServiceProvider({ idp_hint: identityProviders.mock_idp1.uid });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({
      acr: "eidas1",
      account: { email: "test@fia1.fr", sub: "test@fia1.fr" },
    });
    I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
    I.fetch("/api/v2/userinfo", {
      headers: { authorization: "Bearer <access_token>" },
    });
    I.seeResponse({ status: 200 });
  });

  Scenario("un idp_hint inconnu renvoie idp_hint_not_found au FS", ({ I }) => {
    I.amOnServiceProvider({ idp_hint: "not-an-idp-id" });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.follow("/api/v2/authorize/<uid>");
    I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
      error: "idp_hint_not_found",
      error_description: "provided idp_hint could not be found",
    });
  });

  Scenario(
    "un idp_hint d'un FI dont le document échoue à la validation renvoie idp_hint_not_found au FS",
    { bench: (b) => b.withIdentityProvider(fournisseurAuDocumentInvalide) },
    ({ I }) => {
      I.amOnServiceProvider({ idp_hint: fournisseurAuDocumentInvalide.uid });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.follow("/api/v2/authorize/<uid>");
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
        error: "idp_hint_not_found",
        error_description: "provided idp_hint could not be found",
      });
    },
  );
});
