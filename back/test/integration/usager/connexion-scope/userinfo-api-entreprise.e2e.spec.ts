import { COMMUNE_DE_CLAMART_SIRET, TestingBench } from "#testing";
import { MaireClamart } from "@proconnect-gouv/proconnect.api_entreprise/testing/seed/v3-insee-sirene-etablissements-siret";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("GET /api/v2/userinfo", () => {
  it("Connexion d'un usager - le fournisseur de service reçoit l'organisation connue d'API Entreprise", async () => {
    await using bench = await TestingBench.create()
      .withApiEntreprise({
        [COMMUNE_DE_CLAMART_SIRET]: {
          ...MaireClamart,
          enseigne: "HOTEL DE VILLE",
        },
      })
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
    assert.match(
      sub,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    assert.deepEqual(claims, {
      email: "test@fia1.fr",
      organization_label: "Commune de clamart - Hotel de ville",
      roles: ["agent_public", "agent_public_territorial"],
      siret: COMMUNE_DE_CLAMART_SIRET,
    });
  });
});
