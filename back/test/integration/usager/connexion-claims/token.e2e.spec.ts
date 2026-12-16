import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Claims de l'id_token", () => {
  Scenario(
    "un amr exigé par le FS lui revient tel que le FI l'a donné",
    ({ I }) => {
      I.amOnServiceProvider({
        claims: { id_token: { amr: { essential: true } } },
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1", amr: ["pwd"] });
      I.seeIdTokenContains({ amr: ["pwd"] });
    },
  );

  Scenario("sans demande d'amr, le FS ne reçoit pas l'amr du FI", ({ I }) => {
    I.amOnServiceProvider({ claims: { id_token: { amr: undefined } } });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({ acr: "eidas1", amr: ["pwd"] });
    I.seeIdTokenContains({ amr: undefined });
  });

  for (const amr of [null, { essential: true, value: "unknown" }])
    Scenario(
      `un amr demandé (${JSON.stringify(amr)}) que le FI ne donne pas reste absent`,
      ({ I }) => {
        I.amOnServiceProvider({ claims: { id_token: { amr } } });
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("test@fia1.fr");
        I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
        I.signInAtIdentityProvider({ acr: "eidas1", amr: undefined });
        I.seeIdTokenContains({ amr: undefined });
      },
    );

  Scenario("un given_name exigé par le FS lui revient", ({ I }) => {
    I.amOnServiceProvider({
      claims: { id_token: { given_name: { essential: true } } },
    });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({
      account: { given_name: "Angela" },
      acr: "eidas1",
    });
    I.seeIdTokenContains({ given_name: "Angela" });
  });
});
