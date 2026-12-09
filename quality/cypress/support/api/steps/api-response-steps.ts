import { Then } from "@badeball/cypress-cucumber-preprocessor";

/**
 * Response Steps
 *
 * Those steps follow the step `je lance la requête`
 * from ./api-request-steps.ts
 */

Then("le statut de la réponse est {int}", function (status: number) {
  cy.get("@apiResponse").its("status").should("equal", status);
});

Then("le corps de la réponse est {string}", function (expected: string) {
  cy.get("@apiResponse").its("body").should("equal", expected);
});

Then("le corps de la réponse contient {string}", function (expected: string) {
  cy.get("@apiResponse").its("body").should("include", expected);
});
