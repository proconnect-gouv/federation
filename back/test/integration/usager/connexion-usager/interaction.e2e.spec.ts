import { TestingBench, interactionError, interactionLoginHint } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/interaction/:uid", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L77-L83
  it("Connexion d'un usager - mauvaise orthographe d'une adresse e-mail sans suggestion", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "par défaut"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@gendramerie.gouv.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "test@gendramerie.gouv.fr",
    );
    // Et que je suis redirigé vers la page interaction
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.ok(
      page.text.includes('data-testid="interaction-connection-button"'),
    );
    // Alors je vois l'erreur "Adresse e-mail invalide."
    assert.equal(interactionError(page.text), "Adresse e-mail invalide.");
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-usager.feature#L85-L92
  it("Connexion d'un usager - mauvaise orthographe d'une adresse email sans option \"Mémoriser mon adresse sur cet appareil\"", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "par défaut"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@gendramerie.interieur.gouv.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider = await interaction.continueWithEmail(
      "test@gendramerie.interieur.gouv.fr",
    );
    // Et que je suis redirigé vers la page interaction
    const page = await serviceProvider.get(
      identityProvider.response.headers.location,
    );
    assert.ok(
      page.text.includes('data-testid="interaction-connection-button"'),
    );
    // Alors je vois l'erreur "Adresse e-mail invalide."
    assert.equal(interactionError(page.text), "Adresse e-mail invalide.");
    // Et le champ email correspond à "test@gendramerie.interieur.gouv.fr"
    assert.equal(
      interactionLoginHint(page.text),
      "test@gendramerie.interieur.gouv.fr",
    );
  });
});
