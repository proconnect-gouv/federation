import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { htmlPage, TestingBench } from "#testing";

describe("GET /not-found", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/404.feature#L4-L9
  it("should render the not found error page when no route matches", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request.get("/not-found");

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 404,
      text: `Page non trouvée Nous n’arrivons pas à trouver la page que vous souhaitez afficher. Pour en savoir plus sur cette erreur, consultez la page d'aide correspondante - nouvelle fenêtre . - code erreur : Y000404 - id erreur : <uuid> - message erreur : "Cannot GET /not-found"`,
      title: "Page non trouvée - ProConnect",
    });
  });
});
