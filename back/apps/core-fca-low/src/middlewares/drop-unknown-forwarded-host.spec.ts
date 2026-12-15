import express from "express";
import request from "supertest";
import { dropUnknownForwardedHost } from "./drop-unknown-forwarded-host";

describe("dropUnknownForwardedHost", () => {
  const app = express()
    .use(dropUnknownForwardedHost(["proconnect.gouv.fr", "alt.gouv.fr"]))
    .get("/", (req, res) => {
      res.json({ forwardedHost: req.headers["x-forwarded-host"] ?? null });
    });

  it.each`
    header                                      | expected
    ${"proconnect.gouv.fr"}                     | ${"proconnect.gouv.fr"}
    ${"alt.gouv.fr"}                            | ${"alt.gouv.fr"}
    ${"ProConnect.Gouv.fr"}                     | ${"ProConnect.Gouv.fr"}
    ${"example.org"}                            | ${null}
    ${"proconnect.gouv.fr.example.org"}         | ${null}
    ${"example.org, proconnect.gouv.fr"}        | ${null}
    ${"proconnect.gouv.fr, proconnect.gouv.fr"} | ${null}
  `(
    "should turn X-Forwarded-Host $header into $expected",
    async ({ header, expected }) => {
      const response = await request(app)
        .get("/")
        .set("X-Forwarded-Host", header);

      expect(response.body).toEqual({ forwardedHost: expected });
    },
  );

  it("should leave a request without X-Forwarded-Host unchanged", async () => {
    const response = await request(app).get("/");

    expect(response.body).toEqual({ forwardedHost: null });
  });
});
