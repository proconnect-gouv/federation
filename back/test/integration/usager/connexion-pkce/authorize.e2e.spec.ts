import { Scenario, tokenPkceRequest } from "#testing";
import { createHash } from "node:crypto";
import { describe } from "node:test";

const code_challenge = createHash("sha256")
  .update(tokenPkceRequest.code_verifier)
  .digest("base64url");

describe("PKCE", () => {
  Scenario(
    "un code_challenge sans code_challenge_method renvoie invalid_request au FS",
    ({ I }) => {
      I.amOnServiceProvider({
        code_challenge,
        code_challenge_method: undefined,
      });
      I.clickProConnect();
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
        error: "invalid_request",
        error_description:
          "plain code_challenge_method fallback disabled, code_challenge_method must be provided",
      });
    },
  );

  Scenario(
    "un code_challenge_method plain renvoie invalid_request au FS",
    ({ I }) => {
      I.amOnServiceProvider({ code_challenge, code_challenge_method: "plain" });
      I.clickProConnect();
      I.follow("https://fsa1-low.docker.dev-franceconnect.fr/oidc-callback", {
        error: "invalid_request",
        error_description: "not supported value of code_challenge_method",
      });
    },
  );
});
