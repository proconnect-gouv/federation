import { Scenario } from "#testing";
import { describe, it } from "node:test";

describe("Session absente", () => {
  Scenario(
    "un cookie de session inconnu mène quand même à la page interaction",
    ({ I, bench }) => {
      it("le navigateur porte un cookie de session inconnu", () => {
        bench.agent.jar.setCookie(
          "pc_session_id=s%3Aaaaaaa559244e12db08e445edfb6fc39e20055a03f3e3618d3f18d907055276a94d2146dc999ab8c07bd45120f93fa03c8c2e30cb4497a349f299bb4384d7449.x5K8E3fK00eFl1yRIlvArTJQd373CHg7yQ7h1ZEsoKw",
          "127.0.0.1",
          "/",
        );
      });
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.seeResponse({ status: 200 });
      I.seeElement({ role: "button", name: "Continuer" });
    },
  );
});
