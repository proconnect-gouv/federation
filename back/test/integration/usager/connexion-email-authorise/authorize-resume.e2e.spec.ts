import { Scenario } from "#testing";
import { describe } from "node:test";

describe("FS qui limite les domaines e-mail", () => {
  Scenario("un e-mail d'un domaine autorisé se connecte au FS", ({ I }) => {
    I.amOnServiceProvider(
      { scope: "openid uid given_name usual_name email" },
      "mock_sp3",
    );
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("domaine-autorise@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({ acr: "eidas1" });
    I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
    I.fetch("/api/v2/userinfo", {
      headers: { authorization: "Bearer <access_token>" },
    });
    I.seeResponse({ status: 200 });
  });
});
