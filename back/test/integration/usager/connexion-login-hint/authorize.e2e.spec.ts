import { Scenario } from "#testing";
import { describe } from "node:test";

describe("login_hint du FS", () => {
  Scenario(
    "le login_hint du FS mène directement au FI, puis un nouveau login_hint est transmis",
    ({ I }) => {
      I.amOnServiceProvider({ login_hint: "test-login-hint@fia1.fr" });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
        login_hint: "test-login-hint@fia1.fr",
      });
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });

      I.amOnServiceProvider({ login_hint: "test-login-hint@fia2.fr" });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize", {
        login_hint: "test-login-hint@fia2.fr",
      });
    },
  );

  Scenario(
    "le login_hint d'un usager multi FI mène au choix du FI",
    ({ I }) => {
      I.amOnServiceProvider({ login_hint: "test@polyfi.fr" });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.follow("/api/v2/identity-provider-selection");
      I.seeResponse({ status: 200 });
    },
  );
});
