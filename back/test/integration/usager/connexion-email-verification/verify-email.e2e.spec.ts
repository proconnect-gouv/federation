import { type Actor, dataAttribute, essentialAcr, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const MFA_ACR = essentialAcr("eidas0-mfa", "eidas1-mfa", "eidas2", "eidas3");
const INVALID_CODE = "Le code rentré est invalide ou expiré.";

function signInUpToTheEmailVerification(I: Actor, email: string) {
  I.amOnServiceProvider({ claims: MFA_ACR });
  I.clickProConnect();
  I.follow("/api/v2/interaction/<uid>");
  I.continueWithEmail(email);
  I.follow("https://fia2-low.docker.dev-franceconnect.fr/authorize", {
    acr_values: null,
    claims: { id_token: { amr: null, acr: null } },
  });
  I.authenticateAtIdentityProvider({ acr: "eidas1" });
  I.follow("/api/v2/interaction/<uid>/verify");
}

function enterCode(I: Actor, code: string) {
  I.fillField("Code de confirmation", code);
  I.click("Continuer");
}

describe("Vérification de l'e-mail", () => {
  Scenario(
    "l'envoi du premier e-mail échoue : une erreur s'affiche et le compte à rebours du renvoi démarre maintenant",
    { bench: (bench) => bench.withFailingMailer() },
    ({ I }) => {
      const cooldown = 10 * 60 * 1000;
      signInUpToTheEmailVerification(I, "pc@fia2.fr");
      let before = 0;
      it("note l'heure avant la page de vérification", () => {
        before = Date.now();
      });
      I.follow("/api/v2/verify-email");
      I.see(
        "Une erreur est survenue lors de l’envoi de l’e-mail de vérification. Veuillez réessayer plus tard.",
      );
      it("affiche un compte à rebours parti maintenant", () => {
        const after = Date.now();
        const countdownEndDate = Date.parse(
          dataAttribute(I.response.text, "countdown-end-date") ?? "",
        );
        assert.ok(countdownEndDate >= before + cooldown);
        assert.ok(countdownEndDate <= after + cooldown);
      });
    },
  );

  Scenario("un code faux est refusé", ({ I }) => {
    signInUpToTheEmailVerification(I, "pc@fia2.fr");
    I.follow("/api/v2/verify-email");
    I.seeResponse({ status: 200 });
    I.see("Vérifiez les emails envoyés à pc@fia2.fr.");
    enterCode(I, " 00000000 ");
    I.see(INVALID_CODE);
  });

  Scenario(
    "un code faux ne redémarre pas le compte à rebours du renvoi",
    ({ I }) => {
      signInUpToTheEmailVerification(I, "pc@fia2.fr");
      I.follow("/api/v2/verify-email");
      let countdownEndDate: string | undefined;
      it("note la fin du compte à rebours", () => {
        countdownEndDate = dataAttribute(I.response.text, "countdown-end-date");
        assert.ok(countdownEndDate);
      });
      enterCode(I, "00000000");
      I.see(INVALID_CODE);
      it("affiche le même compte à rebours", () => {
        assert.equal(
          dataAttribute(I.response.text, "countdown-end-date"),
          countdownEndDate,
        );
      });
    },
  );

  Scenario(
    "après dix codes faux, la tentative suivante est bloquée",
    ({ I }) => {
      signInUpToTheEmailVerification(I, "pc+aaaaaaaaa@fia2.fr");
      I.follow("/api/v2/verify-email");
      I.seeResponse({ status: 200 });
      I.see("Vérifiez les emails envoyés à pc+aaaaaaaaa@fia2.fr.");
      for (const _attempt of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        enterCode(I, "00000000");
        I.see(INVALID_CODE);
      }
      enterCode(I, "00000000");
      I.see(
        "Vous avez dépassé le nombre de tentatives autorisées. Veuillez réessayer plus tard.",
      );
    },
  );
});
