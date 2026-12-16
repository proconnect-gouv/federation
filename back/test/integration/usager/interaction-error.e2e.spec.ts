import { type Actor, MOCK_SP_QUERY, Scenario } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const onlyErrorParams = (I: Actor) =>
  it("ne renvoie au FS que error, error_description, iss et state", () => {
    assert.deepEqual([...new URL(I.url).searchParams.keys()].sort(), [
      "error",
      "error_description",
      "iss",
      "state",
    ]);
  });

describe("Interaction interrompue", () => {
  Scenario("l'erreur passée en query est renvoyée au FS", ({ I }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.fetch(
      "/api/v2/interaction/<uid>/error?error=access_denied&error_description=nope",
    );
    I.seeResponse({ status: 303 });
    I.follow("/api/v2/authorize/<uid>");
    I.follow(MOCK_SP_QUERY.redirect_uri, {
      error: "access_denied",
      error_description: "nope",
      iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
      state: MOCK_SP_QUERY.state,
    });
    onlyErrorParams(I);
  });

  Scenario("sans erreur en query, le FS reçoit server_error", ({ I }) => {
    I.amOnServiceProvider({});
    I.clickProConnect();
    I.follow("/api/v2/interaction/<uid>");
    I.fetch("/api/v2/interaction/<uid>/error");
    I.seeResponse({ status: 303 });
    I.follow("/api/v2/authorize/<uid>");
    I.follow(MOCK_SP_QUERY.redirect_uri, {
      error: "server_error",
      error_description: "An unexpected error occurred",
      iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
      state: MOCK_SP_QUERY.state,
    });
    onlyErrorParams(I);
  });
});
