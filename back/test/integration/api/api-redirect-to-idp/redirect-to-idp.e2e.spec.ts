import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { htmlPage, TestingBench } from "#testing";

describe("POST /redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-redirect-to-idp.feature#L4-L13
  it("should render the technical error page when the CSRF token is invalid", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request
      .post("/redirect-to-idp")
      .type("form")
      .send({
        acr_values: "eidas1",
        csrfToken:
          "3f42c6c16ef2f1fc63ae9f8ee85b476819e204c91cdb68f39be01ed3faec42f2",
        email: "test@fia1.fr",
        scope: "openid profile",
      });

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 500,
      text: "- code erreur : Y470001 (CsrfBadTokenException) - id erreur : <uuid> Réessayer de vous connecter",
      title: "Accès impossible - ProConnect",
    });
  });
});
