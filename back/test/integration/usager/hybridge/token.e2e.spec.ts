import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Hybridge RIE", () => {
  Scenario(
    "un usager d'un FI RIE qui continue sur ce poste se connecte au FS",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fi-rie.fr");
      I.follow("/api/v2/rie-idp-warning");
      I.seeResponse({ status: 200 });
      I.click("Continuer ici");
      I.follow("https://fia-rie-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
    },
  );
});
