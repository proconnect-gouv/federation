import { TestingBench } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-session-absente.feature#L4-L8
  it("Connexion OK - session inconnue lors de l'appel authorize", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je force un sessionId inexistant dans le cookie de session AgentConnect
    bench.agent.jar.setCookie(
      "pc_session_id=s%3Aaaaaaa559244e12db08e445edfb6fc39e20055a03f3e3618d3f18d907055276a94d2146dc999ab8c07bd45120f93fa03c8c2e30cb4497a349f299bb4384d7449.x5K8E3fK00eFl1yRIlvArTJQd373CHg7yQ7h1ZEsoKw",
      "127.0.0.1",
      "/",
    );
    // Et que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Quand je clique sur le bouton ProConnect
    const { response } = await serviceProvider.clickProConnect();
    // Alors je suis redirigé vers la page interaction
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
  });
});
