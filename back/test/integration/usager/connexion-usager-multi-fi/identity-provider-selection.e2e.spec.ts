import {
  TestingBench,
  formOf,
  identityProviderChoices,
  idpAuthorization,
  pagePath,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/identity-provider-selection", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager-multi-fi.feature#L35-L42
  it("Fournisseur d'identité autre", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@polyfi.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@polyfi.fr");
    // Et je suis redirigé vers la page permettant la selection d'un fournisseur d'identité
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.equal(page.status, 200);
    assert.equal(pagePath(page), "/api/v2/identity-provider-selection");
    // Et je choisis le fournisseur d'identité "Autre (via ProConnect Identité)"
    const form = formOf(page.text, "Continuer");
    assert.ok(form);
    const choice = identityProviderChoices(page.text).find(
      ({ title }) => title === "Autre (via ProConnect Identité)",
    );
    assert.ok(choice);
    const { response } = await serviceProvider.atIdentityProvider(
      await bench.agent
        .post(form.action)
        .type("form")
        .send({ ...form.fields, identityProviderUid: choice.uid }),
    );
    // Alors je suis redirigé vers la page login du fournisseur d'identité "moncomptepro"
    assert.equal(
      idpAuthorization(response.headers.location).origin,
      "https://moncomptepro.docker.dev-franceconnect.fr",
    );
  });
});
describe("GET /api/v2/identity-provider-selection", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager-multi-fi.feature#L62-L69
  it("FI par défaut est accepté par tous les domaines email attachés", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@polyfi.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@polyfi.fr");
    // Et je suis redirigé vers la page permettant la selection d'un fournisseur d'identité
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.equal(page.status, 200);
    assert.equal(pagePath(page), "/api/v2/identity-provider-selection");
    // Alors le fournisseur d'identité "Autre (via ProConnect Identité)" est affiché
    assert.ok(
      identityProviderChoices(page.text).some(
        ({ title }) => title === "Autre (via ProConnect Identité)",
      ),
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager-multi-fi.feature#L71-L78
  it("FI par défaut n'est pas accepté par l'un des domaines email attachés", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "par défaut"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "many@polyfi2.fr"
    // Quand je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("many@polyfi2.fr");
    // Et je suis redirigé vers la page permettant la selection d'un fournisseur d'identité
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.equal(page.status, 200);
    assert.equal(pagePath(page), "/api/v2/identity-provider-selection");
    // Alors le fournisseur d'identité "Autre (via ProConnect Identité)" n'est pas affiché
    assert.ok(
      !identityProviderChoices(page.text).some(
        ({ title }) => title === "Autre (via ProConnect Identité)",
      ),
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager-multi-fi.feature#L80-L87
  it('Le FI "Autre (via ProConnect Identité)" est toujours positionné en dernier', async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@polyfi.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@polyfi.fr");
    // Quand je suis redirigé vers la page permettant la selection d'un fournisseur d'identité
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.equal(page.status, 200);
    assert.equal(pagePath(page), "/api/v2/identity-provider-selection");
    // Alors le fournisseur d'identité "Autre (via ProConnect Identité)" est positionné en dernier dans la liste des fournisseurs d'identité
    assert.equal(
      identityProviderChoices(page.text).at(-1)?.title,
      "Autre (via ProConnect Identité)",
    );
  });
});
