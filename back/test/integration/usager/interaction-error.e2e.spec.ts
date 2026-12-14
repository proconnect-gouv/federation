import { serviceProviders } from "#seed/service-providers";
import { MOCK_SP_QUERY, TestingBench, spCallback } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/interaction/:uid/error", () => {
  for (const { error, error_description, query } of [
    {
      error: "access_denied",
      error_description: "nope",
      query: { error: "access_denied", error_description: "nope" },
    },
    {
      error: "server_error",
      error_description: "An unexpected error occurred",
      query: {},
    },
  ]) {
    it(`should send ${error} "${error_description}" to the service provider when the query is ${JSON.stringify(query)}`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      const serviceProvider = bench.visitServiceProvider();
      const authorize = await serviceProvider.authorize();
      const interaction = new URL(
        authorize.headers.location,
        "http://localhost",
      ).pathname;

      const response = await serviceProvider.get(`${interaction}/error`, query);

      const { params, redirectUri } = spCallback(response.headers.location);
      assert.deepEqual(
        {
          params: Object.fromEntries(params),
          redirectUri,
          status: response.status,
        },
        {
          params: {
            error,
            error_description,
            iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
            state: MOCK_SP_QUERY.state,
          },
          redirectUri: serviceProviders.mock_sp1.redirect_uris[0],
          status: 303,
        },
      );
    });
  }
});
