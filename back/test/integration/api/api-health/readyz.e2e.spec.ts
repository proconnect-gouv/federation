import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TestingBench } from "#testing";

describe("GET /readyz", () => {
  for (const { expected, given } of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-health.feature#L12-L16
    {
      expected: { status: 200, text: "ok" },
      given: { query: {} },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-health.feature#L19-L27
    {
      expected: {
        status: 200,
        text: [
          "[+]mongodb ok",
          "[+]redis ok",
          "[+]api-entreprise ok",
          "[+]mailer ok",
          "[+]hyyyperbridge ok",
          "readyz check passed",
        ].join("\n"),
      },
      given: { query: { verbose: "" } },
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/api/api-health.feature#L29-L35
    {
      expected: {
        status: 200,
        text: [
          "[+]mongodb ok",
          "[+]redis ok",
          "[+]api-entreprise excluded: ok",
          "[+]mailer ok",
          "[+]hyyyperbridge excluded: ok",
          "readyz check passed",
        ].join("\n"),
      },
      given: {
        query: { exclude: ["api-entreprise", "hyyyperbridge"], verbose: "" },
      },
    },
  ]) {
    it(`should answer ${expected.status} when every service is up and the query is ${JSON.stringify(given.query)}`, async () => {
      await using bench = await TestingBench.createTestBench();

      const response = await bench.request.get("/readyz").query(given.query);

      assert.deepStrictEqual(
        { status: response.status, text: response.text },
        expected,
      );
    });
  }
});
