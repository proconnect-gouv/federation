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

describe("GET /api/v2/oidc-callback", () => {
  it("le FI renvoie une erreur sans description : l'usager voit le code d'erreur du FI", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");

    const response = await serviceProvider.get("/api/v2/oidc-callback", {
      error: "access_denied",
      state: identityProvider.state,
    });

    assert.deepEqual(
      {
        code: errorPageCode(response.text),
        message: errorPageMessage(response.text),
        status: response.status,
      },
      { code: "Y020032", message: "access_denied", status: 502 },
    );
  });

  for (const row of [
    {
      code: "Y020026",
      endpoint: "token" as const,
      failure: "server-error",
      message: "unexpected HTTP response status code",
      respond: serverError,
      status: 400,
    },
    {
      code: "Y020027",
      endpoint: "userinfo" as const,
      failure: "server-error",
      message: "unexpected HTTP response status code",
      respond: serverError,
      status: 502,
    },
    {
      code: "Y020027",
      endpoint: "userinfo" as const,
      failure: "unreachable",
      message: "fetch failed",
      respond: unreachable,
      status: 502,
    },
  ]) {
    it(`l'endpoint ${row.endpoint} du FI est en panne (${row.failure}) : l'usager voit l'erreur ${row.code}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .withIdentityProviderResponses({ [row.endpoint]: row.respond })
        .start();
      const serviceProvider = bench.visitServiceProvider();
      const interaction = await serviceProvider.clickProConnect();
      const identityProvider =
        await interaction.continueWithEmail("test@fia1.fr");

      const { response } = await identityProvider.authenticate();

      assert.deepEqual(
        {
          code: errorPageCode(response.text),
          message: errorPageMessage(response.text),
          status: response.status,
        },
        { code: row.code, message: row.message, status: row.status },
      );
    });
  }

  it("le FI renvoie un id_token au claim amr mal formé : l'usager voit l'erreur de validation du jeton", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");

    const { response } = await identityProvider.authenticate({
      idTokenClaims: { amr: "pwd" },
    });

    assert.deepEqual(
      { code: errorPageCode(response.text), status: response.status },
      { code: "Y020030", status: 500 },
    );
  });
});
