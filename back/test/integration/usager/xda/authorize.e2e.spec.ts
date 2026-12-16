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
import type { Agent, Response } from "supertest";

describe("GET /api/v2/authorize", () => {
  it("Prompt=none après une authentification cross-device renvoie login_required au fournisseur de service", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que j'utilise le navigateur "internet"
    // Et que je me connecte au FI RIE avec l'email "xda@fi-rie.fr"
    const internet = bench.visitServiceProvider();
    const internetIdentityProvider = await (
      await internet.clickProConnect()
    ).continueWithEmail("xda@fi-rie.fr");
    const rieIdpWarning = await internet.get(
      internetIdentityProvider.response.headers.location,
    );
    // Et que je clique sur le bouton "Autoriser depuis un poste sécurisé"
    const xdaFlow = await clickButton(
      internet.agent,
      rieIdpWarning,
      "Autoriser depuis un poste sécurisé",
    );
    // Et que j'utilise le navigateur "RIE"
    // Et que je me connecte au FI RIE avec l'email "xda@fi-rie.fr"
    const rie = bench.visitServiceProvider({}, { agent: bench.newAgent() });
    const rieIdentityProvider = await (
      await rie.clickProConnect()
    ).continueWithEmail("xda@fi-rie.fr");
    const rieIdpContinue = await rie.get(
      rieIdentityProvider.response.headers.location,
    );
    await rie
      .atIdentityProvider(
        await clickButton(rie.agent, rieIdpContinue, "Continuer ici"),
      )
      .authenticate();
    // Et que je clique sur le bouton "Autoriser la connexion"
    await clickButton(
      rie.agent,
      await rie.get("/api/v2/cross-device-authentication-requests"),
      "Autoriser la connexion",
    );
    // Et que j'utilise le navigateur "internet"
    // Et que j'affiche les emojis de la XDA
    const emojisForm = xdaEmojisForm(xdaFlow.text);
    assert.ok(emojisForm);
    await submitForm({
      agent: internet.agent,
      body: emojisForm.fields,
      path: emojisForm.action,
    });
    // Et que j'utilise le navigateur "RIE"
    // Et que je clique sur le bouton "Autoriser la connexion"
    const review = await clickButton(
      rie.agent,
      await rie.get("/api/v2/cross-device-authentication-requests"),
      "Autoriser la connexion",
    );
    // Et que je clique sur le bouton "Les émojis correspondent"
    await clickButton(rie.agent, review, "Les émojis correspondent");
    // Et que j'utilise le navigateur "internet"
    // Et que je clique sur le bouton "Continuer"
    const callback = await clickButton(
      internet.agent,
      await internet.get(pagePath(xdaFlow)),
      "Continuer",
    );
    // Et que je suis connecté au fournisseur de service
    const token = await internet.token(
      callbackParams(callback.headers.location).get("code"),
    );
    assert.equal(token.status, 200);

    // Quand je navigue sur la page fournisseur de service "second FS" avec le prompt "none"
    // Et que je clique sur le bouton ProConnect
    const { response } = await bench
      .visitServiceProvider({ prompt: "none" }, { serviceProvider: "mock_sp2" })
      .clickProConnect();

    // Alors je suis redirigé vers le "second FS" avec l'erreur "login_required"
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

async function clickButton(agent: Agent, page: Response, label: string) {
  const form = formOf(page.text, label);
  assert.ok(form, `no "${label}" button on ${pagePath(page)}`);
  return submitForm({ agent, body: form.fields, path: form.action });
}
