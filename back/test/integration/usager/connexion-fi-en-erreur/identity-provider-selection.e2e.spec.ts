import { TestingBench, errorPageCode, formOf } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/identity-provider-selection", () => {
  it("l'usager qui choisit un FI disparu voit l'erreur de FI introuvable", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const selection = await interaction.continueWithEmail("test@polyfi.fr");
    const page = await serviceProvider.get(selection.response.headers.location);
    const form = formOf(page.text, "Continuer");
    assert.ok(form);

    const response = await bench.agent
      .post(form.action)
      .type("form")
      .send({ ...form.fields, identityProviderUid: "fi-disparu" });

    assert.deepEqual(
      { code: errorPageCode(response.text), status: response.status },
      { code: "Y020019", status: 500 },
    );
  });
});
