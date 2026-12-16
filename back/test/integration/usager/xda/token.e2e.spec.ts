import { serviceProviders } from "#seed/service-providers";
import {
  dataAttribute,
  essentialAcr,
  mailLink,
  Scenario,
  tokenRequest,
  xdaEmojisForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const RIE_REDIRECT_URI = serviceProviders.mock_sp1.redirect_uris[1];

describe("Authentification cross-device", () => {
  for (const [reviewerAcr, requesterAcr] of [
    ["eidas2", "eidas1-mfa"],
    ["eidas1", "eidas1"],
  ]) {
    Scenario(
      `un poste RIE connecté en ${reviewerAcr} donne ${requesterAcr} au nouvel appareil`,
      ({ I, bench, mails, session }) => {
        const rie = session("rie");
        I.amOnServiceProvider({ claims: essentialAcr() });
        I.clickProConnect();
        I.follow("/api/v2/interaction/<uid>");
        I.continueWithEmail("xda@fi-rie.fr");
        I.follow("/api/v2/rie-idp-warning");
        I.click("Autoriser depuis un poste sécurisé");
        I.follow("/api/v2/cross-device-authentication-flow/<flow_id>");
        I.seeResponse({ status: 200 });
        it("envoie le lien par e-mail", () => {
          const mail = mails.findLast(({ to }) => to === "xda@fi-rie.fr");
          assert.ok(mailLink(mail?.html));
        });

        rie.amOnServiceProvider({ redirect_uri: RIE_REDIRECT_URI });
        rie.clickProConnect();
        rie.follow("/api/v2/interaction/<rie_uid>");
        rie.continueWithEmail("xda@fi-rie.fr");
        rie.follow("/api/v2/rie-idp-warning");
        rie.click("Continuer ici");
        rie.follow("https://fia-rie-low.docker.dev-franceconnect.fr/authorize");
        rie.signInAtIdentityProvider({ acr: reviewerAcr });
        rie.fetch("/api/v2/cross-device-authentication-requests");
        rie.click("Autoriser la connexion");

        it("le navigateur internet affiche les émojis", async () => {
          const form = xdaEmojisForm(I.response.text);
          assert.ok(form);
          const response = await bench.agent
            .post(form.action)
            .type("form")
            .send(form.fields);
          assert.equal(response.status, 204);
        });

        rie.amOnServiceProvider({ redirect_uri: RIE_REDIRECT_URI });
        rie.clickProConnect();
        rie.fetch("/api/v2/cross-device-authentication-requests");
        rie.click("Autoriser la connexion");
        rie.click("Les émojis correspondent");
        rie.follow("/api/v2/cross-device-authentication-requests/<request_id>");
        rie.fetch(
          "/api/v2/cross-device-authentication-requests/<request_id>/status",
        );
        rie.seeResponse({ status: 200, body: { status: "approved" } });

        I.fetch("/api/v2/cross-device-authentication-flow/<flow_id>");
        it("le parcours est approuvé", () => {
          assert.equal(dataAttribute(I.response.text, "status"), "approved");
        });
        I.click("Continuer");
        I.follow("/api/v2/interaction/<uid>/verify");
        I.follow("/api/v2/authorize/<uid>");
        I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
          code: "<internet_code>",
        });
        I.fetch("/api/v2/token", {
          method: "POST",
          body: new URLSearchParams({
            ...tokenRequest,
            code: "<internet_code>",
          }),
        });
        I.seeResponse({
          status: 200,
          body: { access_token: "<internet_access_token>" },
        });
        I.seeIdTokenContains({ acr: requesterAcr });
        I.fetch("/api/v2/userinfo", {
          headers: { authorization: "Bearer <internet_access_token>" },
        });
        I.seeResponse({ status: 200 });
      },
    );
  }
});
