import { TestingBench, jwtPayload } from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-claims.feature#L4-L11
  it("demande claim amr essential", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "amr"
      claims: { id_token: { amr: { essential: true } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate({ amr: ["pwd"] });
    // Alors la cinématique a renvoyé l'amr "pwd"
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.deepEqual(idToken.amr, ["pwd"]);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-claims.feature#L13-L20
  it("pas de demande du claim amr", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service ne requiert pas le claim "amr"
      claims: { id_token: { amr: undefined } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate({ amr: ["pwd"] });
    // Alors la cinématique n'a pas renvoyé d'amr
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.ok(!("amr" in idToken));
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-claims.feature#L22-L30
  it("demande de claim amr mais FI qui n'en renvoie pas", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service demande le claim "amr"
      claims: { id_token: { amr: null } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que j'utilise un compte usager dont le FI ne fournit pas d'amr
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Alors la cinématique n'a pas renvoyé d'amr
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.ok(!("amr" in idToken));
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/6be1b9e481e7a710282abfb104ca07d99189b4c7/quality/cypress/integration/usager/connexion-claims.feature#L32-L41
  it('demande de claim amr mais FI qui n\'en renvoie pas (amr requis avec la valeur "unknown")', async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "amr" avec la valeur "unknown"
      claims: { id_token: { amr: { essential: true, value: "unknown" } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate({ amr: undefined });
    // Alors la cinématique n'a pas renvoyé d'amr
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.ok(!("amr" in idToken));
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-claims.feature#L43-L50
  it("demande du claim given_name essential", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "given_name"
      claims: { id_token: { given_name: { essential: true } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Quand je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Alors la cinématique a renvoyé le claim "given_name"
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(typeof idToken.given_name, "string");
  });
});
