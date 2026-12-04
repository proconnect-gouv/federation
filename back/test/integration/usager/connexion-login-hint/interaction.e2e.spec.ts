import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { identityProviders } from "#seed/identity-providers";
import { serviceProviders } from "#seed/service-providers";
import {
  agents,
  htmlPage,
  interactionUid,
  patterns,
  redirection,
  TestingBench,
} from "#testing";

describe("GET /interaction/:uid", () => {
  const { key, name } = serviceProviders.mock_sp1;

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-login-hint.feature#L13-L23
  it(`should send the agent signed in as test-login-hint@fia1.fr straight to ${identityProviders.mock_idp2.title} with test-login-hint@fia2.fr prefilled when the service provider hints that email`, async () => {
    await using bench = await TestingBench.createTestBench();
    bench.identityProviders.mock_idp1({
      account: {
        ...agents.jean,
        email: "test-login-hint@fia1.fr",
        sub: "test-login-hint@fia1.fr",
        uid: "test-login-hint@fia1.fr",
      },
    });
    const firstVisit = bench.serviceProviders.mock_sp1({
      login_hint: "test-login-hint@fia1.fr",
    });
    const { interaction: fia1Interaction, resume } = await firstVisit.signIn();

    const { idpRedirection: fia2Redirection } = await bench.serviceProviders
      .mock_sp1(
        { login_hint: "test-login-hint@fia2.fr" },
        { browser: firstVisit.agent },
      )
      .redirectToIdp();

    const idpQuery = (identityProvider: "mock_idp1" | "mock_idp2") => ({
      acr_values: "eidas1",
      claims: '{"id_token":{"amr":null,"acr":null}}',
      client_id: identityProviders[identityProvider].clientID,
      redirect_uri:
        "https://core-fca-low.docker.dev-franceconnect.fr/api/v2/oidc-callback",
      remember_me: "false",
      response_type: "code",
      scope:
        "openid uid given_name usual_name email siren siret organizational_unit belonging_population phone chorusdt",
      sp_id: key,
      sp_name: name,
    });
    const {
      query: { nonce: fia1Nonce, state: fia1State, ...fia1Query },
      ...fia1Redirection
    } = redirection(fia1Interaction);
    const {
      query: { code, ...spQuery },
      ...spRedirection
    } = redirection(resume);
    const {
      query: { nonce: fia2Nonce, state: fia2State, ...fia2Query },
      ...fia2Rest
    } = fia2Redirection;
    assert.deepStrictEqual(
      {
        fia1: { ...fia1Redirection, query: fia1Query },
        fia2: { ...fia2Rest, query: fia2Query },
        sp: { ...spRedirection, query: spQuery },
      },
      {
        fia1: {
          callback: new URL("authorize", identityProviders.mock_idp1.url).href,
          contentType: "text/plain; charset=utf-8",
          fragment: {},
          query: {
            ...idpQuery("mock_idp1"),
            login_hint: "test-login-hint@fia1.fr",
          },
          status: 302,
        },
        fia2: {
          callback: new URL("authorize", identityProviders.mock_idp2.url).href,
          contentType: "text/plain; charset=utf-8",
          fragment: {},
          query: {
            ...idpQuery("mock_idp2"),
            login_hint: "test-login-hint@fia2.fr",
          },
          status: 302,
        },
        sp: {
          callback: serviceProviders.mock_sp1.redirect_uris[0],
          contentType: "text/html; charset=utf-8",
          fragment: {},
          query: {
            iss: "https://core-fca-low.docker.dev-franceconnect.fr/api/v2",
            state: "sp-state-of-at-least-32-characters-long",
          },
          status: 303,
        },
      },
    );
    for (const value of [fia1Nonce, fia1State, fia2Nonce, fia2State, code]) {
      assert.match(value, patterns.randomToken);
    }
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-login-hint.feature#L25-L29
  it("should let the agent choose among the identity providers of test@polyfi.fr when the service provider hints that email", async () => {
    await using bench = await TestingBench.createTestBench();
    const { response: authorize, session } = await bench.serviceProviders
      .mock_sp1({ login_hint: "test@polyfi.fr" })
      .authorize();
    const interaction = await session.agent.get(
      `/interaction/${interactionUid(authorize)}`,
    );

    const response = await session.agent.get(
      interaction.headers.location.replace(/^\/api\/v2/, ""),
    );

    assert.deepStrictEqual(
      {
        location: interaction.headers.location,
        page: htmlPage(response),
        status: interaction.status,
      },
      {
        location: "/api/v2/identity-provider-selection",
        page: {
          contentType: "text/html; charset=utf-8",
          status: 200,
          text: "Choisir votre accès Quel accès voulez-vous utiliser aujourd’hui ? Si votre administration n'est pas répertoriée, sélectionnez \"Autre\". Identity Provider 1 - eIDAS faible - ES256 Identity Provider 2 - eIDAS faible - RS256 Autre (via ProConnect Identité) Continuer Revenir à l'étape précédente Consulter l'aide associée",
          title: "Choix du compte - ProConnect",
        },
        status: 302,
      },
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-496/quality/cypress/integration/usager/connexion-login-hint.feature#L31-L37
  it("should suggest test@polyfi.fr to the agent when the service provider hints the mistyped test@polyfi.rf", async () => {
    await using bench = await TestingBench.createTestBench();
    const { response: authorize, session } = await bench.serviceProviders
      .mock_sp1({ login_hint: "test@polyfi.rf" })
      .authorize();
    const uid = interactionUid(authorize);
    const interaction = await session.agent.get(`/interaction/${uid}`);

    const response = await session.agent.get(
      interaction.headers.location.replace(/^\/api\/v2/, ""),
    );

    assert.deepStrictEqual(
      {
        location: interaction.headers.location.replace(uid, ":uid"),
        page: htmlPage(response),
      },
      {
        location:
          "/api/v2/interaction/:uid?error=invalid_email&user_email=test%40polyfi.rf&email_suggestion=test%40polyfi.fr",
        page: {
          contentType: "text/html; charset=utf-8",
          status: 200,
          text: "Se connecter ou s'inscrire à FSA - FSA1-LOW Email professionnel Format attendu : nom@domaine.fr Adresse e-mail invalide. Vouliez-vous dire test@polyfi.fr ? Mémoriser mon adresse sur cet appareil Continuer Continuer avec Fédération Renater",
          title: "Choix du compte - ProConnect",
        },
      },
    );
  });
});
