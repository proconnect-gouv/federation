import { Scenario } from "#testing";
import { describe } from "node:test";

describe("Page introuvable", () => {
  Scenario("une page inconnue affiche l'erreur Y000404", ({ I }) => {
    I.fetch("/api/v2/not-found");
    I.seeResponse({ status: 404 });
    I.see("code erreur : Y000404");
    I.see("Cannot GET /api/v2/not-found");
    I.seeElement({ role: "heading", name: "Page non trouvée" });
    I.see("Page non trouvée");
  });
});
