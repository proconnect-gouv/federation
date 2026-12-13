import {
  MOCK_SP_QUERY,
  TestingBench,
  introspectionClaims,
  tokenIntrospectionRequest,
  tokenRequest,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("POST /api/v2/token/introspection", () => {
  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/fournisseur-données.feature#L4-L19
  it("Access token valide avec un scope groups", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service "éligible au scope groups"
    const serviceProvider = bench.visitServiceProvider({
      // Et que le fournisseur de service requiert l'accès aux informations des scopes "obligatoires et groups"
      scope: "openid uid given_name usual_name email groups",
    });
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Quand le fournisseur de service demande l'accès aux données au fournisseur de données
    // Et que je mémorise le sub envoyé au fournisseur de service
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const spSub = userinfo.body.sub;
    // Alors le fournisseur de données vérifie l'access token fourni par le fournisseur de service
    const introspection = await bench.agent
      .post("/api/v2/token/introspection")
      .type("form")
      .set({ Accept: "application/token-introspection+jwt" })
      .send({ ...tokenIntrospectionRequest, token: token.body.access_token });
    const tokenIntrospection = introspectionClaims(introspection.text);
    // Et le checktoken endpoint envoie un token d'introspection valide
    assert.equal(tokenIntrospection.active, true);
    assert.deepEqual(Object.keys(tokenIntrospection).sort(), [
      "active",
      "client_id",
      "exp",
      "iat",
      "iss",
      "scope",
      "sub",
      "token_type",
    ]);
    assert.equal(typeof tokenIntrospection.iss, "string");
    assert.notEqual(tokenIntrospection.iss, "");
    assert.equal(typeof tokenIntrospection.token_type, "string");
    assert.notEqual(tokenIntrospection.token_type, "");
    // Et le token d'introspection a une propriété "sub" égale au sub mémorisé
    assert.equal(tokenIntrospection.sub, spSub);
    // Et le token d'introspection a une propriété "scope" égale à "openid uid given_name usual_name email groups"
    assert.equal(
      tokenIntrospection.scope,
      "openid uid given_name usual_name email groups",
    );
    // Et le token d'introspection a une propriété "client_id" avec le client_id du fournisseur de service "éligible au scope groups"
    assert.equal(tokenIntrospection.client_id, MOCK_SP_QUERY.client_id);
    // Et le token d'introspection a une propriété "iat" avec le timestamp de création de l'access token
    assert.ok(
      typeof tokenIntrospection.iat === "number" &&
        tokenIntrospection.iat <= Math.round(Date.now() / 1000),
    );
    // Et le token d'introspection a une propriété "exp" avec le timestamp d'expiration de l'access token
    assert.ok(
      typeof tokenIntrospection.exp === "number" &&
        tokenIntrospection.exp > Math.round(Date.now() / 1000),
    );
  });

  // Migrated from https://github.com/proconnect-gouv/federation/blob/pc-499/quality/cypress/integration/usager/fournisseur-données.feature#L21-L30
  it("Access token expiré", async () => {
    await using bench = await TestingBench.create()
      .withDevelopmentSeed()
      .start();
    // Etant donné que je navigue sur la page fournisseur de service
    const serviceProvider = bench.visitServiceProvider();
    // Et que je clique sur le bouton ProConnect
    const interaction = await serviceProvider.clickProConnect();
    // Et que j'entre l'email "test@fia1.fr"
    // Et que je clique sur le bouton de connexion
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    // Et que je m'authentifie
    const signedIn = await identityProvider.authenticate();
    // Quand je révoque le token ProConnect
    const token = await serviceProvider.token(signedIn.code);
    await bench.agent.post("/api/v2/token/revocation").type("form").send({
      client_id: tokenRequest.client_id,
      client_secret: tokenRequest.client_secret,
      token: token.body.access_token,
    });
    // Et le fournisseur de service demande l'accès aux données au fournisseur de données
    // Alors le fournisseur de données vérifie l'access token fourni par le fournisseur de service
    const introspection = await bench.agent
      .post("/api/v2/token/introspection")
      .type("form")
      .set({ Accept: "application/token-introspection+jwt" })
      .send({ ...tokenIntrospectionRequest, token: token.body.access_token });
    const tokenIntrospection = introspectionClaims(introspection.text);
    // Et le checktoken endpoint envoie un token d'introspection expiré
    assert.deepEqual(tokenIntrospection, { active: false });
  });
});
