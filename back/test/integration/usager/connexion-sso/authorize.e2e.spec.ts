import { serviceProviders } from "#seed/service-providers";
import {
  MOCK_SP_QUERY,
  TestingBench,
  callbackParams,
  idpAuthorization,
  jwtPayload,
  spCallback,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

describe("GET /api/v2/authorize", () => {
  for (const row of [
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L5-L22
    {
      "prompt premier FS": "login",
      "prompt deuxième FS": "disabled",
      prompt: "login",
      prompt2: undefined,
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L5-L23
    {
      "prompt premier FS": "login consent",
      "prompt deuxième FS": "login",
      prompt: "login consent",
      prompt2: "login",
    },
    // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L5-L24
    {
      "prompt premier FS": "disabled",
      "prompt deuxième FS": "login consent",
      prompt: undefined,
      prompt2: "login consent",
    },
  ]) {
    it(`Deux FS avec accès au même FI (prompt premier FS=${row["prompt premier FS"]}, prompt deuxième FS=${row["prompt deuxième FS"]})`, async () => {
      await using bench = await TestingBench.create()
        .withDevelopmentSeed()
        .start();
      // Etant donné que je navigue sur la page fournisseur de service "premier FS"
      const serviceProvider = bench.visitServiceProvider({
        // Et que je rentre "<prompt premier FS>" dans le champ prompt
        prompt: row.prompt,
      });
      // Et que je clique sur le bouton ProConnect
      const interaction = await serviceProvider.clickProConnect();
      // Et que j'entre l'email "test@fia1.fr"
      // Et que je clique sur le bouton de connexion
      const identityProvider =
        await interaction.continueWithEmail("test@fia1.fr");
      // Et que je m'authentifie
      const signedIn = await identityProvider.authenticate();
      // Et que je suis redirigé vers la page fournisseur de service "premier FS"
      assert.equal(
        spCallback(signedIn.response.headers.location).redirectUri,
        MOCK_SP_QUERY.redirect_uri,
      );
      // Et que je suis connecté au fournisseur de service
      const token = await serviceProvider.token(signedIn.code);
      const userinfo = await serviceProvider.userinfo(token.body.access_token);
      assert.equal(token.status, 200);
      assert.equal(userinfo.status, 200);
      // Et que je navigue sur la page fournisseur de service "second FS"
      const serviceProvider2 = bench.visitServiceProvider(
        {
          // Et que je rentre "<prompt deuxième FS>" dans le champ prompt
          prompt: row.prompt2,
        },
        { serviceProvider: "mock_sp2" },
      );
      // Quand je clique sur le bouton ProConnect
      const interaction2 = await serviceProvider2.clickProConnect();
      // Alors je suis redirigé vers la page fournisseur de service "second FS"
      assert.equal(
        spCallback(interaction2.response.headers.location).redirectUri,
        serviceProviders.mock_sp2.redirect_uris[0],
      );
      // Et je suis connecté au fournisseur de service
      const token2 = await serviceProvider2.token(
        callbackParams(interaction2.response.headers.location).get("code"),
      );
      const userinfo2 = await serviceProvider2.userinfo(
        token2.body.access_token,
      );
      assert.equal(token2.status, 200);
      assert.equal(userinfo2.status, 200);
    });
  }

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L77-L89
  it("La session n'est pas ré-utilisée lorsque le niveau ACR n'est pas satisfait", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service demande le claim "acr"
      claims: { id_token: { amr: undefined, acr: null } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et que je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et que la cinématique a utilisé le niveau de sécurité "eidas1"
    const idpRequest = idpAuthorization(
      identityProvider.response.headers.location,
    );
    assert.deepEqual(
      { acr_values: idpRequest.acr_values, claims: idpRequest.claims },
      {
        acr_values: null,
        claims: {
          id_token: {
            amr: null,
            acr: {
              essential: true,
              values: ["eidas1", "eidas1-mfa", "eidas2", "eidas3"],
            },
          },
        },
      },
    );
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas1");
    // Quand je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {},
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect deux facteurs
    const { response } = await serviceProvider2.clickProConnect({
      claims: {
        id_token: {
          acr: {
            essential: true,
            values: [
              "eidas0-mfa",
              "eidas1-mfa",
              "eidas2",
              "eidas3",
              "https://proconnect.gouv.fr/assurance/self-asserted-2fa",
              "https://proconnect.gouv.fr/assurance/consistency-checked-2fa",
            ],
          },
        },
      },
    });
    // Alors je suis redirigé vers la page interaction
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L91-L105
  it("La session est ré-utilisée lorsque le niveau ACR est satisfait", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert le claim "acr" avec la valeur "eidas1-mfa"
      claims: { id_token: { acr: { essential: true, value: "eidas1-mfa" } } },
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que le fournisseur d'identité garantit un niveau de sécurité "eidas1-mfa"
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate({ acr: "eidas1-mfa" });
    // Et que je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et que la cinématique a utilisé le niveau de sécurité "eidas1-mfa"
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    assert.equal(idToken.acr, "eidas1-mfa");
    // Et que je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service requiert le claim "acr" avec la valeur "eidas1-mfa"
        claims: { id_token: { acr: { essential: true, value: "eidas1-mfa" } } },
      },
      { serviceProvider: "mock_sp2" },
    );
    // Et que je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(interaction2.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    // Et je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(
      callbackParams(interaction2.response.headers.location).get("code"),
    );
    const userinfo = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo.status, 200);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L107-L121
  it("La session est ré-utilisée lorsque l'authentification respecte le max_age", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et que je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et que je mémorise l'auth_time envoyé au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const idToken = jwtPayload(token.body.id_token);
    const spAuthTime = idToken.auth_time;
    mock.timers.enable({ apis: ["Date"], now: Date.now() + 1100 });
    // `_clock` is never read: `using` only resets the mocked Date when this test ends.
    using _clock = mock.timers;
    // Et que je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service demande un max_age de 3600 secondes
        max_age: "3600",
      },
      { serviceProvider: "mock_sp2" },
    );
    // Quand je clique sur le bouton ProConnect
    const interaction2 = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page fournisseur de service "second FS"
    assert.equal(
      spCallback(interaction2.response.headers.location).redirectUri,
      serviceProviders.mock_sp2.redirect_uris[0],
    );
    // Et je suis connecté au fournisseur de service
    const token2 = await serviceProvider2.token(
      callbackParams(interaction2.response.headers.location).get("code"),
    );
    const userinfo = await serviceProvider2.userinfo(token2.body.access_token);
    assert.equal(token2.status, 200);
    assert.equal(userinfo.status, 200);
    // l'auth_time est celui de l'authentification auprès du FI, pas celui de la réutilisation de la session
    // Et l'auth_time transmis au fournisseur de service est identique à l'auth_time mémorisé
    const idToken2 = jwtPayload(token2.body.id_token);
    assert.equal(idToken2.auth_time, spAuthTime);
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/connexion-sso.feature#L123-L136
  it("La session n'est pas ré-utilisée lorsque l'authentification est plus ancienne que le max_age", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "premier FS"
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Et que je suis redirigé vers la page fournisseur de service "premier FS"
    assert.equal(
      spCallback(signedIn.response.headers.location).redirectUri,
      MOCK_SP_QUERY.redirect_uri,
    );
    // Et que je suis connecté au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    assert.equal(token.status, 200);
    assert.equal(userinfo.status, 200);
    // l'auth_time est en secondes : 2 secondes d'attente garantissent un écart supérieur à 1 seconde
    // Et que j'attends 2 secondes
    mock.timers.enable({ apis: ["Date"], now: Date.now() + 2000 });
    // `_clock` is never read: `using` only resets the mocked Date when this test ends.
    using _clock = mock.timers;
    // Et que je navigue sur la page fournisseur de service "second FS"
    const serviceProvider2 = bench.visitServiceProvider(
      {
        // Et que le fournisseur de service demande un max_age de 1 secondes
        max_age: "1",
      },
      { serviceProvider: "mock_sp2" },
    );
    // Quand je clique sur le bouton ProConnect
    const { response } = await serviceProvider2.clickProConnect();
    // Alors je suis redirigé vers la page interaction
    assert.ok(
      response.text.includes('data-testid="interaction-connection-button"'),
    );
  });
});
