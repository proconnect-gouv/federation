import { Scenario } from "#testing";
import { describe } from "node:test";

describe("siret_hint du FS", () => {
  Scenario("le siret_hint du FS est transmis au FI", ({ I }) => {
    I.amOnServiceProvider({ siret_hint: "21340126800130" });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      siret_hint: "21340126800130",
    });
  });
});
