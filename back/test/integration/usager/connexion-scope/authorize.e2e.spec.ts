import { MOCK_SP_QUERY, Scenario } from "#testing";
import { describe } from "node:test";

describe("Scopes demandés par le FS", () => {
  Scenario("un scope vide mène à la page d'erreur Y000400", ({ I }) => {
    I.amOnServiceProvider({ scope: undefined });
    I.clickProConnect();
    I.see("code erreur : Y000400");
  });

  Scenario("sans scope openid, le FS reçoit invalid_request", ({ I }) => {
    I.amOnServiceProvider({ scope: "uid given_name usual_name email" });
    I.clickProConnect();
    I.follow(MOCK_SP_QUERY.redirect_uri, {
      error: "invalid_request",
      error_description:
        "openid scope must be requested when using the claims parameter",
    });
  });

  Scenario(
    "un scope que le FS n'est pas habilité à demander lui renvoie invalid_scope",
    ({ I }) => {
      I.amOnServiceProvider(
        {
          scope: "openid uid given_name usual_name email belonging_population",
        },
        "mock_sp3",
      );
      I.clickProConnect();
      I.follow("https://fsa3-low.docker.dev-franceconnect.fr/oidc-callback", {
        error: "invalid_scope",
        error_description: "requested scope is not allowed",
      });
    },
  );
});
