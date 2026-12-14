import { TestingBench, errorPageCode, errorPageMessage } from "#testing";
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
});
