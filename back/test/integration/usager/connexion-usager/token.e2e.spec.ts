import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Connexion d'un usager", () => {
  for (const [email, authorize] of [
    [
      "iknowthisemail@fia1.fr",
      "https://fia1-low.docker.dev-franceconnect.fr/authorize",
    ],
    [
      "iknowthisemail@FIA1.fr",
      "https://fia1-low.docker.dev-franceconnect.fr/authorize",
    ],
    [
      "iknowthisemail@fia2.fr",
      "https://fia2-low.docker.dev-franceconnect.fr/authorize",
    ],
    [
      "albus.dumbledore@example.com",
      "https://moncomptepro.docker.dev-franceconnect.fr/authorize",
    ],
  ]) {
    Scenario(
      `${email} est envoyé au FI attaché à son domaine et se connecte au FS`,
      ({ I }) => {
        I.amOnServiceProvider({});
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail(email);
        I.follow(authorize);
        I.signInAtIdentityProvider({ acr: "eidas1" });
        I.seeResponse({
          status: 200,
          body: { access_token: "<access_token>" },
        });
        I.fetch("/api/v2/userinfo", {
          headers: { authorization: "Bearer <access_token>" },
        });
        I.seeResponse({ status: 200 });
      },
    );
  }
});
