import { Then, When } from "@badeball/cypress-cucumber-preprocessor";

Then("je suis redirigé vers la page interaction", function () {
  cy.get('[data-testid="interaction-connection-button"]').should("be.visible");
});

When("j'entre l'email {string}", function (email: string) {
  cy.get("#email-input").clearThenType(email);
});

When("je clique sur le bouton de connexion", function () {
  cy.get('[data-testid="interaction-connection-button"]').click();
});

When("je clique sur la suggestion d'email corrigé", function () {
  cy.get("a#email-suggestion-link").click();
});

Then("le champ email correspond à {string}", function (email: string) {
  cy.get("#email-input").invoke("val").should("be.equal", email);
});

Then("le bouton {string} est {string}", (buttonText, state) => {
  const assertion = state === "désactivé" ? "be.disabled" : "not.be.disabled";
  cy.contains("button", buttonText).should(assertion);
});

Then("je suis redirigé vers la page de déconnexion", function () {
  cy.contains(
    "Vous êtes bien déconnecté, vous pouvez fermer votre navigateur.",
  );
});
