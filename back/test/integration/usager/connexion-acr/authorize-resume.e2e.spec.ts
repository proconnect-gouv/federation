import { essentialAcr, Scenario } from "#testing";
import { describe } from "node:test";

describe("Niveau de sécurité non satisfait", () => {
  for (const [acr, idpAcr] of [
    ["eidas1", "eidas2"],
    ["eidas2", "eidas1"],
  ]) {
    Scenario(
      `un acr ${acr} exigé que le FI garantit en ${idpAcr} renvoie access_denied au FS`,
      ({ I }) => {
        I.amOnServiceProvider({ claims: essentialAcr(acr) });
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("test@fia1.fr");
        I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
        I.authenticateAtIdentityProvider({ acr: idpAcr });
        I.follow("/api/v2/interaction/<uid>/verify");
        I.follow("/api/v2/authorize/<uid>");
        I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
          error: "access_denied",
          error_description: "requested ACRs could not be satisfied",
        });
      },
    );
  }
});
