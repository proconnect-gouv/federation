import { identityProviders } from "#seed/identity-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  errorPageCode,
  errorPageMessage,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/interaction/:uid/verify", () => {
  it("should restart the interaction when the session lacks the identity provider login", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const authorize = await bench.visitServiceProvider().authorize();
    const interaction = new URL(authorize.headers.location, "http://localhost")
      .pathname;

    const response = await bench.agent.get(`${interaction}/verify`);

    assert.deepEqual(
      { location: response.headers.location, status: response.status },
      { location: interaction, status: 302 },
    );
  });

  it("should render the internal error page when the session cannot be saved", async () => {
    // Etant donné un usager dont l'interaction a démarré sans connexion au FI
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const authorize = await bench.visitServiceProvider().authorize();
    const interaction = new URL(authorize.headers.location, "http://localhost")
      .pathname;
    // Et Redis refuse toute écriture
    const multi = bench.redis.multi.bind(bench.redis);
    Object.assign(bench.redis, {
      multi: () =>
        Object.assign(multi(), {
          exec: () => Promise.reject(new Error("EXECABORT")),
        }),
    });

    // Quand il revient sur la vérification
    const response = await bench.agent.get(`${interaction}/verify`);

    // Alors il voit la page d'erreur interne
    assert.deepEqual(
      { code: errorPageCode(response.text), status: response.status },
      { code: "Y000500", status: 500 },
    );
  });

  it("should render the session not found error page when the browser sends no cookie", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();

    const response = await bench.agent.get(
      "/api/v2/interaction/unknown-interaction/verify",
    );

    assert.deepEqual(
      {
        code: errorPageCode(response.text),
        message: errorPageMessage(response.text),
        status: response.status,
      },
      {
        code: "oidc-provider-error:session-not-found",
        message: "interaction session id cookie not found",
        status: 400,
      },
    );
  });

  it("should render the internal error page when the stored interaction is unreadable", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const authorize = await bench.visitServiceProvider().authorize();
    const interaction = new URL(authorize.headers.location, "http://localhost")
      .pathname;
    const uid = interaction.split("/").at(-1);
    await bench.redis.set(`OIDC-P:Interaction:${uid}`, "not json");

    const response = await bench.agent.get(`${interaction}/verify`);

    assert.deepEqual(
      { code: errorPageCode(response.text), status: response.status },
      { code: "Y000500", status: 500 },
    );
  });

  it("should send the user back to the interaction page when the identity provider was disabled since sign in", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    await identityProvider.authenticate();
    const authorize = await serviceProvider.authorize();
    const interaction2 = new URL(authorize.headers.location, "http://localhost")
      .pathname;
    await bench.agent.get(interaction2);
    await bench.updateIdentityProvider(identityProviders.mock_idp1.uid, {
      $set: { active: false },
    });

    const response = await bench.agent.get(`${interaction2}/verify`);

    assert.deepEqual(
      { location: response.headers.location, status: response.status },
      { location: interaction2, status: 302 },
    );
    assert.ok(bench.lastEvent("FC_IDP_DISABLED"));
  });

  it("should send login_required to the service provider when the identity provider was disabled since sign in under prompt=none", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    await identityProvider.authenticate();
    await bench.updateIdentityProvider(identityProviders.mock_idp1.uid, {
      $set: { active: false },
    });

    const { response } = await bench
      .visitServiceProvider({ prompt: "none" })
      .clickProConnect();

    assert.deepEqual(
      {
        error: callbackParams(response.headers.location).get("error"),
        errorDescription: callbackParams(response.headers.location).get(
          "error_description",
        ),
        redirectUri: spCallback(response.headers.location).redirectUri,
      },
      {
        error: "login_required",
        errorDescription: "end-user authentication is required",
        redirectUri: MOCK_SP_QUERY.redirect_uri,
      },
    );
  });
});
