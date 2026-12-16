import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Connexion d'un usager", () => {
  Scenario(
    "un usager d'une organisation privée est refusé par un FS public avec l'erreur Y500015",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("albus.dumbledore@example.com");
      I.follow("https://moncomptepro.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({
        account: { siret: "41816609600069" },
      });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.seeElement({ role: "heading", name: "Email non autorisé" });
      I.see("code erreur : Y500015");
    },
  );
});
