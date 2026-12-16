import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Connexion d'un usager", () => {
  Scenario(
    "un usager d'une organisation privée revient au FS qui accepte le privé",
    ({ I }) => {
      I.amOnServiceProvider({}, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("albus.dumbledore@example.com");
      I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({
        account: { siret: "41816609600069" },
      });
      I.returnToServiceProvider();
      I.seeResponse({ status: 200 });
    },
  );
});
