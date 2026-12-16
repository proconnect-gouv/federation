import { Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const AUTRE = "Autre (via ProConnect Identité)";

describe("Choix du FI pour un usager multi FI", () => {
  Scenario(
    "choisir Autre (via ProConnect Identité) mène à moncomptepro",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@polyfi.fr");
      I.follow("/api/v2/identity-provider-selection");
      I.seeResponse({ status: 200 });
      I.checkOption(AUTRE);
      I.click("Continuer");
      I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
    },
  );

  Scenario(
    "Autre (via ProConnect Identité) est proposé en dernier quand tous les domaines l'acceptent",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@polyfi.fr");
      I.follow("/api/v2/identity-provider-selection");
      I.seeResponse({ status: 200 });
      it("propose Autre en dernier", () => {
        assert.equal(I.grabTextFromAll({ role: "radio" }).at(-1), AUTRE);
      });
    },
  );

  Scenario(
    "Autre (via ProConnect Identité) n'est pas proposé quand un domaine le refuse",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("many@polyfi2.fr");
      I.follow("/api/v2/identity-provider-selection");
      I.seeResponse({ status: 200 });
      I.dontSeeElement({ role: "radio", name: AUTRE });
    },
  );
});
