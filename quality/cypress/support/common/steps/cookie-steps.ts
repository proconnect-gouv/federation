import { Given, Then, When } from "@badeball/cypress-cucumber-preprocessor";
import {
  checkCookieExists,
  getEnv,
  getIdentityProviderByDescription,
} from "../helpers";

Given("je supprime tous les cookies", function () {
  cy.clearAllCookies();
});

Then(
  /^les cookies ProConnect (docker|integ01) sont présents$/,
  function (env: string) {
    const { federationRootUrl, name } = getEnv();
    const url = new URL(federationRootUrl);
    const domain = url.hostname;

    checkCookieExists("pc_session_id", domain);

    // there is 1 more cookie in integ01 env
    const cookiesCount = env === "docker" ? 7 : 8;
    cy.getCookies({ domain })
      .should("have.length", cookiesCount)
      .then((cookies: Cypress.Cookie[]) => {
        // FC cookies are intercepted by Cypress on integ01.
        // We force sameSite=none to test cross-domain.
        // The sameSite check can only be done on the docker environment.
        if (name === "docker") {
          cookies.forEach((cookie) =>
            expect(cookie).to.have.property("sameSite", "lax"),
          );
        }
      });
  },
);

When(
  "je supprime les cookies du fournisseur d'identité {string}",
  function (description: string) {
    const { url } = getIdentityProviderByDescription(description);
    cy.clearCookies({ domain: new URL(url).hostname });
  },
);
