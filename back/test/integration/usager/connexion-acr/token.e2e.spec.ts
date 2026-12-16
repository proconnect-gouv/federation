import { essentialAcr, Scenario } from "#testing";
import { describe } from "node:test";

describe("Niveau de sécurité d'une connexion", () => {
  for (const acr of ["eidas1", "eidas2", "eidas3"]) {
    Scenario(`un acr ${acr} exigé par le FS est exigé du FI`, ({ I }) => {
      I.amOnServiceProvider({ claims: essentialAcr(acr) });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
        acr_values: null,
        claims: {
          id_token: { amr: null, acr: { essential: true, value: acr } },
        },
      });
      I.signInAtIdentityProvider({ acr });
      I.seeIdTokenContains({ acr });
    });
  }

  Scenario("un acr exigé sans valeur demande eidas1 au FI", ({ I }) => {
    I.amOnServiceProvider({ claims: essentialAcr() });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      acr_values: "eidas1",
      claims: { id_token: { amr: null, acr: null } },
    });
    I.signInAtIdentityProvider({ acr: "eidas1" });
    I.seeIdTokenContains({ acr: "eidas1" });
  });

  Scenario(
    "un FI non MFA ne reçoit aucune exigence et son eidas1-mfa est accepté",
    ({ I }) => {
      I.amOnServiceProvider({
        claims: essentialAcr("eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3"),
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia2.fr");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize", {
        acr_values: null,
        claims: { id_token: { amr: null, acr: null } },
      });
      I.signInAtIdentityProvider({ acr: "eidas1-mfa" });
      I.seeIdTokenContains({ acr: "eidas1-mfa" });
    },
  );

  Scenario("acr_values connus sont transmis au FI", ({ I }) => {
    I.amOnServiceProvider({ acr_values: "eidas2 eidas3" });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      acr_values: "eidas2 eidas3",
      claims: { id_token: { amr: null, acr: null } },
    });
    I.signInAtIdentityProvider({ acr: "eidas2" });
    I.seeIdTokenContains({ acr: "eidas2" });
  });

  Scenario("acr_values inconnu n'est pas transmis au FI", ({ I }) => {
    I.amOnServiceProvider({ acr_values: "inconnu" });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      acr_values: null,
      claims: { id_token: { amr: null, acr: null } },
    });
    I.signInAtIdentityProvider({ acr: "eidas1" });
    I.seeIdTokenContains({ acr: "eidas1" });
  });

  Scenario("seuls les acr_values connus sont transmis au FI", ({ I }) => {
    I.amOnServiceProvider({ acr_values: "inconnu eidas3" });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      acr_values: "eidas3",
      claims: { id_token: { amr: null, acr: null } },
    });
    I.signInAtIdentityProvider({ acr: "eidas3" });
    I.seeIdTokenContains({ acr: "eidas3" });
  });

  Scenario("le FS reçoit l'acr du FI même au-dessus de sa demande", ({ I }) => {
    I.amOnServiceProvider({ acr_values: "eidas1" });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize", {
      acr_values: "eidas1",
      claims: { id_token: { amr: null, acr: null } },
    });
    I.signInAtIdentityProvider({ acr: "eidas3" });
    I.seeIdTokenContains({ acr: "eidas3" });
  });

  Scenario("un acr inconnu renvoyé par le FI devient eidas1", ({ I }) => {
    I.amOnServiceProvider({ acr_values: "eidas1" });
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.continueWithEmail("test@fia1.fr");
    I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
    I.signInAtIdentityProvider({ acr: "inconnu" });
    I.seeIdTokenContains({ acr: "eidas1" });
  });
});
