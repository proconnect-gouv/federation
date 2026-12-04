import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { htmlPage, interactionUid, TestingBench } from "#testing";

describe("GET /interaction/:uid", () => {
  it("should render the identity provider choice when the service provider sends no hint", async () => {
    await using bench = await TestingBench.createTestBench();
    const { response: authorize, session } = await bench.serviceProviders
      .mock_sp1()
      .authorize();
    const uid = interactionUid(authorize);

    const response = await session.agent.get(`/interaction/${uid}`);

    assert.deepStrictEqual(htmlPage(response), {
      contentType: "text/html; charset=utf-8",
      status: 200,
      text: "Se connecter ou s'inscrire à FSA - FSA1-LOW Email professionnel Format attendu : nom@domaine.fr Mémoriser mon adresse sur cet appareil Continuer Continuer avec Fédération Renater",
      title: "Choix du compte - ProConnect",
    });
  });
});
