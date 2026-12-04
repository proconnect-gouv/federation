import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { htmlPage, interactionUid, TestingBench } from "#testing";

describe("GET /interaction/:uid/verify", () => {
  it("should restart the interaction when the session lacks the identity provider login", async () => {
    await using bench = await TestingBench.createTestBench();
    const { response: authorize, session } = await bench.serviceProviders
      .mock_sp1()
      .authorize();
    const uid = interactionUid(authorize);

    const response = await session.agent.get(`/interaction/${uid}/verify`);

    assert.deepStrictEqual(
      { location: response.headers.location, status: response.status },
      { location: `/api/v2/interaction/${uid}`, status: 302 },
    );
  });

  it("should render the session not found error page when the browser sends no cookie", async () => {
    await using bench = await TestingBench.createTestBench();

    const response = await bench.request.get(
      "/interaction/unknown-interaction/verify",
    );

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 400,
      text: `Nous n’arrivons pas à vous connecter à votre service en ligne pour l’instant. Fermez cette page et essayez de vous reconnecter depuis le site sur lequel vous étiez. - code erreur : oidc-provider-error:session-not-found - id erreur : <uuid> - message erreur : "interaction session id cookie not found"`,
      title: "Accès impossible - ProConnect",
    });
  });

  it("should render the internal error page when the stored interaction is unreadable", async () => {
    await using bench = await TestingBench.createTestBench();
    const { response: authorize, session } = await bench.serviceProviders
      .mock_sp1()
      .authorize();
    const uid = interactionUid(authorize);
    await bench.redis.set(`OIDC-P:Interaction:${uid}`, "not json");

    const response = await session.agent.get(`/interaction/${uid}/verify`);

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 500,
      text: "Pour en savoir plus sur cette erreur, consultez la page d'aide correspondante - nouvelle fenêtre . - code erreur : Y000500 - id erreur : <uuid> Signaler l'erreur",
      title: "Accès impossible - ProConnect",
    });
  });
});
