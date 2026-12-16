import { essentialAcr, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Vérification de l'e-mail", () => {
  Scenario(
    "un e-mail passe-droit va au FI non MFA avec les acr demandés par le FS",
    ({ I }) => {
      I.amOnServiceProvider({ claims: essentialAcr("eidas0", "eidas0-mfa") });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test+mfa@fia2.fr");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize", {
        acr_values: null,
        claims: {
          id_token: {
            amr: null,
            acr: { essential: true, values: ["eidas0", "eidas0-mfa"] },
          },
        },
      });
    },
  );

  Scenario(
    "rafraîchir la page de vérification n'envoie pas un second e-mail",
    ({ I, mails }) => {
      I.amOnServiceProvider({
        claims: essentialAcr("eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3"),
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("pc@fia2.fr");
      I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize", {
        acr_values: null,
        claims: { id_token: { amr: null, acr: null } },
      });
      I.authenticateAtIdentityProvider({ acr: "eidas1" });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/verify-email");
      I.seeResponse({ status: 200 });
      I.see("Vérifiez les emails envoyés à pc@fia2.fr.");
      I.fetch("/api/v2/verify-email", {});
      it("n'a envoyé qu'un e-mail", () => {
        assert.equal(mails.length, 1);
      });
    },
  );
});
