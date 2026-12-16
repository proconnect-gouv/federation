import { essentialAcr, Scenario } from "#testing";
import { describe } from "node:test";

describe("Session partagée entre fournisseurs de service", () => {
  for (const [first, second] of [
    ["login", undefined],
    ["login consent", "login"],
    [undefined, "login consent"],
  ]) {
    Scenario(
      `un second FS (prompt=${second}) réutilise la session ouverte par un premier FS (prompt=${first})`,
      ({ I }) => {
        I.amOnServiceProvider({ prompt: first });
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("test@fia1.fr");
        I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
        I.signInAtIdentityProvider({ acr: "eidas1" });
        I.seeResponse({
          status: 200,
          body: { access_token: "<access_token>" },
        });
        I.fetch("/api/v2/userinfo", {
          headers: { authorization: "Bearer <access_token>" },
        });
        I.seeResponse({ status: 200 });

        I.amOnServiceProvider({ prompt: second }, "mock_sp2");
        I.clickProConnect();
        I.follow("/api/v2/interaction/<second_uid>");
        I.returnToServiceProvider();
        I.seeResponse({
          status: 200,
          body: { access_token: "<second_access_token>" },
        });
        I.fetch("/api/v2/userinfo", {
          headers: { authorization: "Bearer <second_access_token>" },
        });
        I.seeResponse({ status: 200 });
      },
    );
  }

  Scenario(
    "la session n'est pas réutilisée quand elle ne satisfait pas l'acr exigé",
    ({ I }) => {
      I.amOnServiceProvider({
        claims: { id_token: { amr: undefined, acr: null } },
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
        acr_values: "eidas1",
        claims: { id_token: { amr: null, acr: null } },
      });
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeIdTokenContains({ acr: "eidas1" });

      I.amOnServiceProvider(
        {
          claims: essentialAcr(
            "eidas0-mfa",
            "eidas1-mfa",
            "eidas2",
            "eidas3",
            "https://proconnect.gouv.fr/assurance/self-asserted-2fa",
            "https://proconnect.gouv.fr/assurance/consistency-checked-2fa",
          ),
        },
        "mock_sp2",
      );
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.seeResponse({ status: 200 });
      I.seeElement({ role: "button", name: "Continuer" });
    },
  );

  Scenario(
    "la session est réutilisée quand elle satisfait l'acr exigé",
    ({ I }) => {
      I.amOnServiceProvider({ claims: essentialAcr("eidas1-mfa") });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1-mfa" });
      I.seeIdTokenContains({ acr: "eidas1-mfa" });

      I.amOnServiceProvider({ claims: essentialAcr("eidas1-mfa") }, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.returnToServiceProvider();
      I.seeResponse({
        status: 200,
        body: { access_token: "<second_access_token>" },
      });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <second_access_token>" },
      });
      I.seeResponse({ status: 200 });
    },
  );

  Scenario(
    "la session réutilisée dans le max_age garde l'auth_time de l'authentification au FI",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeIdTokenContains({ auth_time: "<auth_time>" });

      I.wait(1.1);
      I.amOnServiceProvider({ max_age: "3600" }, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.returnToServiceProvider();
      I.seeIdTokenContains({ auth_time: "<auth_time>" });
    },
  );

  Scenario(
    "la session n'est pas réutilisée quand l'authentification dépasse le max_age",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });

      I.wait(2);
      I.amOnServiceProvider({ max_age: "1" }, "mock_sp2");
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.seeResponse({ status: 200 });
      I.seeElement({ role: "button", name: "Continuer" });
    },
  );
});
