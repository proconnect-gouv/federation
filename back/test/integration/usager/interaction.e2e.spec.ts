import { TestingBench, errorPageCode, errorPageMessage } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/interaction/:uid", () => {
  it("should render the internal error page when Redis drops before the interaction page loads", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .withoutRedisOfflineQueue()
      .start();
    const authorize = await bench.visitServiceProvider().authorize();
    const interaction = new URL(authorize.headers.location, "http://localhost")
      .pathname;
    bench.redis.disconnect();

    const response = await bench.agent.get(interaction);

    assert.deepEqual(
      {
        code: errorPageCode(response.text),
        message: errorPageMessage(response.text),
        status: response.status,
      },
      {
        code: "Y000500",
        message:
          "Stream isn't writeable and enableOfflineQueue options is false",
        status: 500,
      },
    );
  });
});
