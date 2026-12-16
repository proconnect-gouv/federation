import { identityProviders } from "#seed/identity-providers";
import { MOCK_SP_QUERY, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Vérification de l'interaction", () => {
  Scenario(
    "sans connexion au FI dans la session, l'interaction recommence",
    ({ I }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.fetch("/api/v2/interaction/<uid>/verify");
      I.seeResponse({ status: 302 });
      I.follow("/api/v2/interaction/<uid>");
    },
  );

  Scenario(
    "sans cookie, le navigateur voit l'erreur de session introuvable",
    ({ I }) => {
      I.fetch("/api/v2/interaction/unknown-interaction/verify");
      I.seeResponse({ status: 400 });
      I.see("code erreur : oidc-provider-error:session-not-found");
      I.see('message erreur : "interaction session id cookie not found"');
    },
  );

  Scenario(
    "une interaction stockée illisible affiche l'erreur interne",
    ({ I, redis }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      it("l'interaction stockée devient illisible", async () => {
        await redis.set(`OIDC-P:Interaction:${I.grab("uid")}`, "not json");
      });
      I.fetch("/api/v2/interaction/<uid>/verify");
      I.seeResponse({ status: 500 });
      I.see("code erreur : Y000500");
    },
  );

  Scenario(
    "un FI désactivé depuis la connexion renvoie l'usager à la page d'interaction",
    ({ I, bench }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      it("le FI est désactivé", async () => {
        await bench.updateIdentityProvider(identityProviders.mock_idp1.uid, {
          $set: { active: false },
        });
      });
      I.fetch("/api/v2/interaction/<second_uid>/verify");
      I.seeResponse({ status: 302 });
      I.follow("/api/v2/interaction/<second_uid>");
      it("journalise FC_IDP_DISABLED", () => {
        assert.ok(bench.lastEvent("FC_IDP_DISABLED"));
      });
    },
  );

  Scenario(
    "un FI désactivé depuis la connexion renvoie login_required au FS en prompt=none",
    ({ I, bench }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.signInAtIdentityProvider({ acr: "eidas1" });
      it("le FI est désactivé", async () => {
        await bench.updateIdentityProvider(identityProviders.mock_idp1.uid, {
          $set: { active: false },
        });
      });
      I.amOnServiceProvider({ prompt: "none" });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<second_uid>");
      I.follow("/api/v2/interaction/<second_uid>/verify");
      I.follow("/api/v2/authorize/<second_uid>");
      I.follow(MOCK_SP_QUERY.redirect_uri, {
        error: "login_required",
        error_description: "end-user authentication is required",
      });
    },
  );
});
