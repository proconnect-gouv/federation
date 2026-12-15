import request from "supertest";

import { TestingBench } from "#testing";

describe("GET /api/v2/.well-known/openid-configuration", () => {
  it.each`
    forwardedHost                                 | expectedOrigin
    ${"example.org"}                              | ${"https://core-fca-low.docker.dev-franceconnect.fr"}
    ${"core-fca-low.docker.dev-franceconnect.fr"} | ${"https://core-fca-low.docker.dev-franceconnect.fr"}
  `(
    "should build endpoints on $expectedOrigin when X-Forwarded-Host is $forwardedHost",
    async ({ forwardedHost, expectedOrigin }) => {
      await using bench = await TestingBench.create().start();

      const response = await request(bench.app.getHttpServer())
        .get("/api/v2/.well-known/openid-configuration")
        .set("Host", "core-fca-low.docker.dev-franceconnect.fr")
        .set("X-Forwarded-Proto", "https")
        .set("X-Forwarded-Host", forwardedHost);

      expect(response.status).toBe(200);
      const urls = Object.entries(response.body).filter(
        ([key]) =>
          key === "issuer" || key.endsWith("_endpoint") || key === "jwks_uri",
      );
      expect(urls.length).toBeGreaterThan(3);
      urls.forEach(([key, url]) => {
        expect([key, new URL(url as string).origin]).toEqual([
          key,
          expectedOrigin,
        ]);
      });
    },
  );
});
