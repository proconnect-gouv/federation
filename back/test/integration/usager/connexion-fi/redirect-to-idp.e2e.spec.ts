import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  errorPageCode,
  errorPageTitle,
  idpAuthorization,
  linkHref,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/redirect-to-idp", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/2f85128ca4c449e393b0f3533c96d57fe7f26722/quality/cypress/integration/usager/connexion-fi.feature#L4-L11
  it("Je me rends sur la page du FI et je récupère correctement le sp_id", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const { response } = await interaction.continueWithEmail("test@fia1.fr");
    // Et je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Alors la page du FI affiche l'id du FS "premier FS"
    assert.equal(
      idpAuthorization(response.headers.location).sp_id,
      serviceProviders.mock_sp1.key,
    );
    assert.equal(
      bench.lastEvent("IDP_CHOSEN")?.idpLabel,
      identityProviders.mock_idp1.title,
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/2f85128ca4c449e393b0f3533c96d57fe7f26722/quality/cypress/integration/usager/connexion-fi.feature#L13-L20
  it("Je me rends sur la page du FI et je récupère correctement le sp_name", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Quand je clique sur le bouton de connexion
    const { response } = await interaction.continueWithEmail("test@fia1.fr");
    // Et je suis redirigé vers la page login du fournisseur d'identité "par défaut"
    assert.equal(
      idpAuthorization(response.headers.location).origin,
      "https://fia1-low.docker.dev-franceconnect.fr",
    );
    // Alors la page du FI affiche le nom du FS "premier FS"
    assert.equal(
      idpAuthorization(response.headers.location).sp_name,
      serviceProviders.mock_sp1.name,
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/2f85128ca4c449e393b0f3533c96d57fe7f26722/quality/cypress/integration/usager/connexion-fi.feature#L22-L32
  it("J'utilise un fournisseur d'identité désactivé", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia3.fr"
    // Quand je clique sur le bouton de connexion
    const { response } = await interaction.continueWithEmail("test@fia3.fr");
    // Alors je suis redirigé vers la page erreur technique
    // Et le titre de la page d'erreur est "Accès indisponible"
    // Et le code d'erreur est "Y020017"
    assert.deepEqual(
      {
        code: errorPageCode(response.text),
        status: response.status,
        title: errorPageTitle(response.text),
      },
      { code: "Y020017", status: 400, title: "Accès indisponible" },
    );
    // Et je clique sur le bouton Réessayer de vous connecter
    const retryLink = linkHref(response.text, "Réessayer de vous connecter");
    assert.ok(retryLink);
    const page = await serviceProvider.get(retryLink);
    // Et je suis redirigé vers la page erreur du fournisseur de service
    assert.equal(
      spCallback(page.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    assert.ok(spCallback(page.headers.location).params.has("error"));
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/b71ccf01b820538506854e6255a50199759779e2/quality/cypress/integration/usager/connexion-fi.feature#L36-L43
  it("J'utilise un domaine email attaché ne redirigeant vers aucun FI et il n'y a pas de FI par défaut", async () => {
    await using bench = await TestingBench.create()
      .withConfig({ App: { defaultIdpId: "" } })
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@unknown.fr"
    // Quand je clique sur le bouton de connexion
    const { response } = await interaction.continueWithEmail("test@unknown.fr");
    // Alors je suis redirigé vers la page erreur technique
    assert.ok(response.text.includes('data-testid="error-section"'));
    // Et le titre de la page d'erreur est "Accès impossible"
    assert.equal(errorPageTitle(response.text), "Accès impossible");
    // Et le code d'erreur est "Y500001"
    assert.equal(errorPageCode(response.text), "Y500001");
  });
});
