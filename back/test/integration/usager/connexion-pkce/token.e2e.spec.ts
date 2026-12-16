import { Scenario, tokenPkceRequest } from "#testing";
import { createHash } from "node:crypto";
import { describe } from "node:test";

describe("PKCE", () => {
  Scenario(
    "le FS échange son code avec le code_verifier S256 et lit le userinfo",
    ({ I }) => {
      I.amOnServiceProvider({
        code_challenge: createHash("sha256")
          .update(tokenPkceRequest.code_verifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      });
      I.clickProConnect();
      I.follow("/api/v2/interaction/<uid>");
      I.continueWithEmail("test@fia1.fr");
      I.follow("https://fia1-low.docker.dev-franceconnect.fr/authorize");
      I.authenticateAtIdentityProvider({ acr: "eidas1" });
      I.follow("/api/v2/interaction/<uid>/verify");
      I.follow("/api/v2/authorize/<uid>");
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
        code: "<code>",
      });
      I.fetch("/api/v2/token", {
        method: "POST",
        body: new URLSearchParams({ ...tokenPkceRequest, code: "<code>" }),
      });
      I.seeResponse({ status: 200, body: { access_token: "<access_token>" } });
      I.fetch("/api/v2/userinfo", {
        headers: { authorization: "Bearer <access_token>" },
      });
      I.seeResponse({ status: 200 });
    },
  );
});
