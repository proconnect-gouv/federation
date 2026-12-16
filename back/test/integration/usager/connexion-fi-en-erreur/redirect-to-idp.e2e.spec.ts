import { TestingBench, errorPageCode, errorPageMessage } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const serverError = () =>
  new Response("<html>503 Service Unavailable</html>", {
    headers: { "content-type": "text/html" },
    status: 503,
  });

const unreachable = (): Response => {
  throw new TypeError("fetch failed");
};

describe("POST /api/v2/redirect-to-idp", () => {
  for (const row of [
    {
      message: "unexpected HTTP response status code",
      respond: serverError,
      scenario: "la découverte du FI répond une erreur serveur",
    },
    {
      message: "fetch failed",
      respond: unreachable,
      scenario: "le FI est injoignable",
    },
  ]) {
    it(`${row.scenario} : l'usager voit l'erreur de découverte du FI`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .withIdentityProviderResponses({ "openid-configuration": row.respond })
        .start();
      const serviceProvider = bench.visitServiceProvider();
      const interaction = await serviceProvider.clickProConnect();

      const { response } = await interaction.continueWithEmail("test@fia1.fr");

      assert.deepEqual(
        {
          code: errorPageCode(response.text),
          message: errorPageMessage(response.text),
          status: response.status,
        },
        { code: "Y020031", message: row.message, status: 502 },
      );
    });
  }
});
