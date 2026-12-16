import { essentialAcr, Scenario } from "#testing";
import { describe } from "node:test";

describe("E-mail passe-droit", () => {
  Scenario(
    "un FI non MFA reçoit l'exigence MFA pour un e-mail passe-droit",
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
});
