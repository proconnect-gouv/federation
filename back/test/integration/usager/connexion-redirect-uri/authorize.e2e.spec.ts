import { Scenario } from "#testing";
import { describe } from "node:test";

const MALFORMED =
  "redirect_uri must match /^https?:\\/\\/[^/].+$/ regular expression";

describe("redirect_uri invalide", () => {
  for (const [redirect_uri, code, message] of [
    ["", "Y000400", MALFORMED],
    ["example.com", "Y000400", MALFORMED],
    [
      "https://my-malicious-url.fr/callback",
      "oidc-provider-rendered-error:invalid_redirect_uri",
      "redirect_uri did not match any of the client's registered redirect_uris",
    ],
  ]) {
    Scenario(
      `redirect_uri="${redirect_uri}" affiche l'erreur ${code} sans lien retour vers le FS`,
      ({ I }) => {
        I.amOnServiceProvider({ redirect_uri });
        I.clickProConnect();
        I.see(`code erreur : ${code}`);
        I.see(`message erreur : "${message}"`);
        I.dontSee("Réessayer de vous connecter");
      },
    );
  }
});
