import { Given, When } from "@badeball/cypress-cucumber-preprocessor";
import { getApiRequests } from "../../common/helpers";

/**
 * Request Steps
 *
 * Those steps prepare the step `je lance la requête`
 * They are followed by the response steps
 * from ./api-response-steps.ts
 */

Given("je prépare une requête {string}", function (requestKey: string) {
  this.apiRequest = getApiRequests(requestKey);
  expect(this.apiRequest).to.exist;
});

When("je lance la requête", function () {
  const requestOptions: Partial<Cypress.RequestOptions> = {
    ...this.apiRequest,
    failOnStatusCode: false,
  };
  cy.api(requestOptions).as("apiResponse");
});
