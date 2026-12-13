import {
  TestingBench,
  errorPageCode,
  errorPageMessage,
  linkHref,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-redirect-uri.feature#L5-L16
    {
      redirectUri: "",
      error: "Y000400",
      errorDescription:
        "redirect_uri must match /^https?:\\/\\/[^/].+$/ regular expression",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-redirect-uri.feature#L5-L17
    {
      redirectUri: "example.com",
      error: "Y000400",
      errorDescription:
        "redirect_uri must match /^https?:\\/\\/[^/].+$/ regular expression",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-redirect-uri.feature#L5-L18
    {
      redirectUri: "https://my-malicious-url.fr/callback",
      error: "oidc-provider-rendered-error:invalid_redirect_uri",
      errorDescription:
        "redirect_uri did not match any of the client's registered redirect_uris",
    },
  ]) {
    it(`Erreur ${row.error} redirect_uri=${row.redirectUri}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je navigue sur la page fournisseur de service
      const serviceProvider = bench.visitServiceProvider({
        // Et que le fournisseur de service envoie la redirect_uri "<redirectUri>"
        redirect_uri: row.redirectUri,
      });
      // Et que je clique sur le bouton ProConnect
      const { response } = await serviceProvider.clickProConnect();
      // Alors je suis redirigé vers la page erreur technique
      assert.ok(response.text.includes('data-testid="error-section"'));
      // Et le code d'erreur est "<error>"
      assert.equal(errorPageCode(response.text), row.error);
      // Et le message d'erreur est "<errorDescription>"
      assert.equal(errorPageMessage(response.text), row.errorDescription);
      // Et le lien retour vers le FS n'est pas affiché dans la page erreur technique
      assert.equal(
        linkHref(response.text, "Réessayer de vous connecter"),
        undefined,
      );
    });
  }
});
