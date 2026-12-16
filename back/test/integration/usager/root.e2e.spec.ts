import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Racine du site", () => {
  Scenario(
    "la racine redirige définitivement vers le site ProConnect",
    ({ I }) => {
      I.fetch("/api/v2/");
      I.seeResponse({
        status: 301,
        headers: { location: "https://www.proconnect.gouv.fr" },
      });
    },
  );
});
