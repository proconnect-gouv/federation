import { idpEndSession, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Déconnexion d'un usager", () => {
  Scenario(
    "le FS qui déconnecte l'usager l'envoie à la déconnexion du FI sans client_id",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.clickLogout();
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/session/end", {
        client_id: null,
        post_logout_redirect_uri:
          "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/client/logout-callback",
      });
      it("donne au FI le jeton qu'il a émis, sans autre paramètre", () => {
        assert.equal(
          idpEndSession(I.url).idTokenHintIssuer,
          "https://fia1-low.docker.dev-franceconnect.fr",
        );
      });
    },
  );
});
