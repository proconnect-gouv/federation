import { Scenario } from "#testing";
import { describe } from "node:test";

describe("login_hint transmis au FI", () => {
  Scenario("l'e-mail saisi est transmis au FI en login_hint", ({ I }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("fia@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      login_hint: "fia@fia1.fr",
    });
  });
});
