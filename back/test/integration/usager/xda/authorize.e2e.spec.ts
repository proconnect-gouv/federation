import { serviceProviders } from "#seed/service-providers";
import {
  TestingBench,
  callbackParams,
  formOf,
  pagePath,
  spCallback,
  submitForm,
  xdaEmojisForm,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/authorize", () => {
  it("Prompt=none après une authentification cross-device renvoie login_required au fournisseur de service", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    const serviceProvider = bench.visitServiceProvider();
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("xda@fi-rie.fr");
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    const form = formOf(page.text, "Vérifier depuis le poste sécurisé");
    assert.ok(form);
    const page2 = await submitForm({
      agent: bench.agent,
      body: form.fields,
      path: form.action,
    });
    const xdaFlowPath = pagePath(page2);
    const rieBrowser = bench.newAgent();
    const serviceProvider2 = bench.visitServiceProvider(
      { redirect_uri: serviceProviders.mock_sp1.redirect_uris[1] },
      { agent: rieBrowser },
    );
    const interaction2 = await serviceProvider2.clickProConnect();
    const identityProvider2 =
      await interaction2.continueWithEmail("xda@fi-rie.fr");
    const page3 = await serviceProvider2.get(
      identityProvider2.response.headers.location,
    );
    const form2 = formOf(page3.text, "Continuer");
    assert.ok(form2);
    const page4 = await submitForm({
      agent: rieBrowser,
      body: form2.fields,
      path: form2.action,
    });
    await serviceProvider2.atIdentityProvider(page4).authenticate();
    const page5 = await serviceProvider2.get(
      "/api/v2/cross-device-authentication-requests",
    );
    const form3 = formOf(page5.text, "Vérifier");
    assert.ok(form3);
    await submitForm({
      agent: rieBrowser,
      body: form3.fields,
      path: form3.action,
    });
    const emojisForm = xdaEmojisForm(page2.text);
    assert.ok(emojisForm);
    await submitForm({
      agent: bench.agent,
      body: emojisForm.fields,
      path: emojisForm.action,
    });
    const page7 = await serviceProvider2.get(
      "/api/v2/cross-device-authentication-requests",
    );
    const form4 = formOf(page7.text, "Vérifier");
    assert.ok(form4);
    const page8 = await submitForm({
      agent: rieBrowser,
      body: form4.fields,
      path: form4.action,
    });
    const form5 = formOf(page8.text, "Oui");
    assert.ok(form5);
    await submitForm({
      agent: rieBrowser,
      body: form5.fields,
      path: form5.action,
    });
    const page10 = await serviceProvider.get(xdaFlowPath);
    const form6 = formOf(
      page10.text,
      "Continuer vers le Fournisseur de Service",
    );
    assert.ok(form6);
    const page11 = await submitForm({
      agent: bench.agent,
      body: form6.fields,
      path: form6.action,
    });
    const token = await serviceProvider.token(
      callbackParams(page11.headers.location).get("code"),
    );
    assert.equal(token.status, 200);

    const { response } = await bench
      .visitServiceProvider({ prompt: "none" }, { serviceProvider: "mock_sp2" })
      .clickProConnect();

    assert.equal(response.status, 303);
    assert.deepEqual(
      {
        error: callbackParams(response.headers.location).get("error"),
        redirectUri: spCallback(response.headers.location).redirectUri,
      },
      {
        error: "login_required",
        redirectUri: serviceProviders.mock_sp2.redirect_uris[0],
      },
    );
  });
});
