import { Scenario } from "#testing";
import { describe } from "node:test";

describe("FI au userinfo non signé", () => {
  Scenario("un FI au userinfo non signé connecte l'usager au FS", ({ I }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia2.fr");
    I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({ acr: "eidas1" });
    I.seeResponse({ status: 200 });
  });
});
