import { Scenario } from "#testing";
import { describe, it } from "node:test";

describe("Page d'interaction", () => {
  Scenario(
    "Redis tombé avant la page d'interaction affiche l'erreur interne",
    { bench: (bench) => bench.withoutRedisOfflineQueue() },
    ({ I, redis }) => {
      I.amOnServiceProvider({});
      I.clickProConnect();
      it("Redis tombe", () => {
        redis.disconnect();
      });
      I.follow("/api/v2/interaction/<uid>");
      I.seeResponse({ status: 500 });
      I.see("code erreur : Y000500");
      I.see(
        `message erreur : "Stream isn't writeable and enableOfflineQueue options is false"`,
      );
    },
  );
});
