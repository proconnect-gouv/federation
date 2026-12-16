import { Scenario, tokenRequest, xdaEmojisForm } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("Authentification cross-device", () => {
  Scenario(
    "après une authentification cross-device, prompt=none renvoie login_required au second FS",
    ({ I, bench, session }) => {
      const rie = session("rie");
      I.amOnServiceProvider({});
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("xda@fi-rie.fr");
      I.follow("/api/v2/rie-idp-warning");
      I.click("Autoriser depuis un poste sécurisé");
      I.follow("/api/v2/cross-device-authentication-flow/<flow_id>");

      rie.amOnServiceProvider({});
      rie.clickProConnect();
      rie.follow("/api/v2/interaction/<rie_uid>");
      rie.continueWithEmail("xda@fi-rie.fr");
      rie.follow("/api/v2/rie-idp-warning");
      rie.click("Continuer ici");
      rie.follow("https://fia-rie-low.docker.dev-franceconnect.fr/authorize");
      rie.signInAtIdentityProvider({ acr: "eidas1" });
      rie.fetch("/api/v2/cross-device-authentication-requests");
      rie.click("Autoriser la connexion");

      it("le navigateur internet affiche les émojis", async () => {
        const form = xdaEmojisForm(I.response.text);
        assert.ok(form);
        await bench.agent.post(form.action).type("form").send(form.fields);
      });

      rie.fetch("/api/v2/cross-device-authentication-requests");
      rie.click("Autoriser la connexion");
      rie.click("Les émojis correspondent");

      I.fetch("/api/v2/cross-device-authentication-flow/<flow_id>");
      I.click("Continuer");
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/authorize/<uid>");
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
        code: "<internet_code>",
      });
      I.fetch("/api/v2/token", {
        method: "POST",
        body: new URLSearchParams({ ...tokenRequest, code: "<internet_code>" }),
      });
      I.seeResponse({ status: 200 });

      I.amOnServiceProvider({ prompt: "none" }, "mock_sp2");
      I.clickProConnect();
      I.seeResponse({ status: 303 });
      I.follow("https://fsa2-low.docker.dev-franceconnect.fr/oidc-callback", {
        error: "login_required",
      });
    },
  );
});
