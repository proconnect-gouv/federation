import { Then, When } from "@badeball/cypress-cucumber-preprocessor";

When("la base de données est réinitialisée", function () {
  cy.resetMongo();
});

Then("la boîte de réception contient 1 e-mail", () => {
  cy.maildevGetAllMessages().then((messages) => {
    expect(messages).to.have.length(1);
  });
});
