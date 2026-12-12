import { Then, When } from "@badeball/cypress-cucumber-preprocessor";
import { getIdentityProviderByDescription } from "../../common/helpers";

Then(
  /je suis redirigé vers la page login du fournisseur d'identité "([^"]*)"/,
  function (description: string) {
    const { url } = getIdentityProviderByDescription(description);
    cy.url().should("include", url);
  },
);

When("je m'authentifie", function () {
  cy.get("button[type='submit']").click();
});

When(
  "j'utilise le compte usager avec l'email {string}",
  function (email: string) {
    cy.get('input[name="email"]').type(`{selectAll}${email}`);
  },
);

When("j'utilise l'identité avec le sub {string}", function (sub: string) {
  cy.get('input[name="sub"]').type(`{selectAll}${sub}`, {
    force: true,
  });
});

When("j'utilise un compte usager sans email", function () {
  cy.get('input[name="email"]').clear();
});

Then(
  /la page du FI affiche remember_me "([^"]*)"/,
  function (expectedValue: string) {
    cy.contains(`"remember_me": "${expectedValue}"`);
  },
);

Then("le champ identifiant correspond à {string}", function (email: string) {
  cy.get('input[name="email"]').should("have.value", email);
});
