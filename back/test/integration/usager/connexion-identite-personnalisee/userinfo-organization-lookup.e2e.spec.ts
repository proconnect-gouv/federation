import {
  COMMUNE_DE_CLAMART_SIRET,
  Sub,
  TestingBench,
  jwtPayload,
} from "#testing";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  it("Connexion d'un usager - sans récupération des données d'organisation, le fournisseur de service reçoit le rôle agent_public", async () => {
    await using bench = await TestingBench.create()
      .withConfig({ ApiEntreprise: { featureFetchOrganizationData: false } })
      .withDevelopmentSeed()
      .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET })
      .start();
    const serviceProvider = bench.visitServiceProvider({
      scope: "openid email siret roles organization_label",
    });
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const { sub, ...claims } = userinfo.body;
    assert.ok(Sub.isValid(sub));
    assert.deepEqual(claims, {
      email: "test@fia1.fr",
      roles: ["agent_public"],
      siret: COMMUNE_DE_CLAMART_SIRET,
    });
  });

  it("Connexion d'un usager - API Entreprise renvoie un établissement illisible, le fournisseur de service privé reçoit des rôles vides", async () => {
    await using bench = await TestingBench.create()
      .withApiEntreprise({
        [COMMUNE_DE_CLAMART_SIRET]: Response.json({ data: {} }),
      })
      .withDevelopmentSeed()
      .withIdentityProviderAccount({ siret: COMMUNE_DE_CLAMART_SIRET })
      .start();
    const serviceProvider = bench.visitServiceProvider(
      { scope: "openid email siret roles organization_label" },
      { serviceProvider: "mock_sp2" },
    );
    const interaction = await serviceProvider.clickProConnect();
    const identityProvider =
      await interaction.continueWithEmail("test@fia1.fr");
    const signedIn = await identityProvider.authenticate();
    const token = await serviceProvider.token(signedIn.code);
    const userinfo = await serviceProvider.userinfo(token.body.access_token);
    const { aud, exp, iat, iss, sub, ...claims } = jwtPayload(userinfo.text);
    assert.ok(Sub.isValid(sub));
    assert.deepEqual(claims, {
      email: "test@fia1.fr",
      roles: [],
      siret: COMMUNE_DE_CLAMART_SIRET,
    });
  });
});
