import { essentialAcr, Scenario } from "#testing";
import { describe } from "node:test";

describe("acr_values et acr exigé ensemble", () => {
  Scenario(
    "acr_values eidas3 devient exigé avec un acr eidas2 exigé : un FI en eidas2 doit se reconnecter",
    ({ I }) => {
      I.amOnServiceProvider({
        acr_values: "eidas3",
        claims: essentialAcr("eidas2"),
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({ acr: "eidas2" });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/authorize/<uid>");
      I.follow("/api/v2/interaction/<second_uid>");
      I.seeResponse({ status: 200 });
    },
  );
});
