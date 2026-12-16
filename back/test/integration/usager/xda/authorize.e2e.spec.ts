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
    const code = await signInApprovedFromRieComputer(bench, "xda@fi-rie.fr");
    const token = await bench.visitServiceProvider().token(code);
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

async function signInApprovedFromRieComputer(
  bench: TestingBench,
  email: string,
) {
  const requester = bench.visitServiceProvider();
  const requesterIdentityProvider = await (
    await requester.clickProConnect()
  ).continueWithEmail(email);
  const warning = await requester.get(
    requesterIdentityProvider.response.headers.location,
  );
  const flow = await clickButton(
    bench.agent,
    warning,
    "Vérifier depuis le poste sécurisé",
  );

  const rieComputer = bench.visitServiceProvider(
    {},
    { agent: bench.newAgent() },
  );
  const reviewerIdentityProvider = await (
    await rieComputer.clickProConnect()
  ).continueWithEmail(email);
  const reviewerWarning = await rieComputer.get(
    reviewerIdentityProvider.response.headers.location,
  );
  await rieComputer
    .atIdentityProvider(
      await clickButton(rieComputer.agent, reviewerWarning, "Continuer"),
    )
    .authenticate();
  await clickButton(
    rieComputer.agent,
    await rieComputer.get("/api/v2/cross-device-authentication-requests"),
    "Vérifier",
  );
  const emojisForm = xdaEmojisForm(flow.text);
  assert.ok(emojisForm);
  await submitForm({
    agent: bench.agent,
    body: emojisForm.fields,
    path: emojisForm.action,
  });
  const review = await clickButton(
    rieComputer.agent,
    await rieComputer.get("/api/v2/cross-device-authentication-requests"),
    "Vérifier",
  );
  await clickButton(rieComputer.agent, review, "Oui");

  const approved = await requester.get(pagePath(flow));
  const callback = await clickButton(
    bench.agent,
    approved,
    "Continuer vers le Fournisseur de Service",
  );
  return callbackParams(callback.headers.location).get("code");
}

async function clickButton(agent: Agent, page: Response, label: string) {
  const form = formOf(page.text, label);
  assert.ok(form, `no "${label}" button on ${pagePath(page)}`);
  return submitForm({ agent, body: form.fields, path: form.action });
}
