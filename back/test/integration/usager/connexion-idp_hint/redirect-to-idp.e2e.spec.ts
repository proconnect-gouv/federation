import { identityProviders } from "#seed/identity-providers";
import { type Actor, Scenario } from "#testing";
import { describe } from "node:test";

function signInAtTheFirstServiceProvider(I: Actor) {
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
}

describe("idp_hint avec une session ouverte", () => {
  Scenario(
    "un idp_hint du FI de la session ramène directement au second FS",
    ({ I }) => {
      signInAtTheFirstServiceProvider(I);
      I.amOnServiceProvider(
        { idp_hint: identityProviders.mock_idp1.uid },
        "mock_sp2",
      );
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.returnToServiceProvider();
      I.seeResponse({ status: 200 });
    },
  );

  Scenario(
    "un idp_hint d'un autre FI que celui de la session mène à ce FI",
    ({ I }) => {
      signInAtTheFirstServiceProvider(I);
      I.amOnServiceProvider(
        { idp_hint: identityProviders.mock_idp2.uid },
        "mock_sp2",
      );
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize");
    },
  );
});
