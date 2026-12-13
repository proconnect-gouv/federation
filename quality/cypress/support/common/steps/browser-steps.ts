import { When } from "@badeball/cypress-cucumber-preprocessor";

When("je reviens en arrière", () => cy.go("back"));
