import { Then } from "@badeball/cypress-cucumber-preprocessor";
import { ChainableElement } from "../../common/types";

function getContactSupportLink(): ChainableElement {
  return cy.get(
    `a[href*="mailto:${encodeURIComponent("support+federation@proconnect.gouv.fr")}"]`,
  );
}

Then(
  /^le lien vers le support (est|n'est pas) affiché$/,
  function (text: string) {
    const isVisible = text === "est";
    getContactSupportLink().should(isVisible ? "be.visible" : "not.be.visible");
  },
);

Then(
  /^le lien est celui par défaut avec le fs "([^"]+)", le fi "([^"]+)" et l'erreur "([^"]+)"$/,
  function (spName: string, idpName: string, errorCode: string) {
    getContactSupportLink()
      .invoke("attr", "href")
      .then((hrefValue) => {
        const matches = hrefValue.match(/subject=([^&]+)&body=([^&]+)/);
        expect(matches).to.have.length(3);
        const subject = decodeURIComponent(matches[1]);
        const body = decodeURIComponent(matches[2]);

        expect(subject).to.contains(`Signaler l’erreur ${errorCode}`);
        expect(body).to.contains(`Je souhaitais me connecter à « ${spName} ».`);
        expect(body).to.contains(
          `Mon fournisseur d’identité est « ${idpName} ».`,
        );
      });
  },
);
