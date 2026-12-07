import { Given, Then, When } from "@badeball/cypress-cucumber-preprocessor";
import { useSimulatedBrowser } from "../../common/helpers";

const REVIEW_PAGE_TITLE = "Vérifiez une session sur un nouvel appareil";
const RIE_IDP_WARNING_PAGE_TITLE = "Authentification hors RIE";
const XDA_PAGE_TITLE = "Vérifier cet appareil depuis l'ordinateur RIE";

When(
  "je me connecte au FI RIE avec l'email {string}",
  function (email: string) {
    cy.get("#email-input").clearThenType(email);
    cy.get('[data-testid="interaction-connection-button"]').click();
    cy.contains("h1", RIE_IDP_WARNING_PAGE_TITLE).should("be.visible");
    cy.contains("button", "Continuer").click();
    cy.get("button[type='submit']").click();
  },
);

When("je clique sur le bouton {string}", function (buttonText: string) {
  cy.contains("button", buttonText).click();
});

Then("le bouton {string} n'est pas affiché", function (buttonText: string) {
  cy.contains("button", buttonText).should("not.exist");
});

Then(
  "je suis redirigé vers la page du parcours d'authentification cross-device",
  function () {
    cy.url().should("include", "/cross-device-authentication-flow/");
    cy.contains("h1", XDA_PAGE_TITLE).should("be.visible");
  },
);

Given(
  "je mémorise l'URL de la page du parcours d'authentification cross-device",
  function () {
    cy.url().as("xdaFlowPageUrl");
  },
);

When(
  "le polling de la page du parcours renvoie le statut {string}",
  function (status: string) {
    cy.intercept("GET", "**/cross-device-authentication-status/*", { status });
  },
);

Then(
  "je suis sur l'URL mémorisée de la page du parcours d'authentification cross-device",
  function () {
    cy.get<string>("@xdaFlowPageUrl").then((url) => {
      cy.url().should("eq", url);
    });
  },
);

When(
  "je retourne sur l'URL mémorisée de la page du parcours d'authentification cross-device",
  function () {
    cy.get<string>("@xdaFlowPageUrl").then((url) => cy.visit(url));
  },
);

Then(
  "je vois que la demande d'authentification cross-device a déjà été utilisée",
  function () {
    cy.contains("h1", "Demande de connexion déjà utilisée").should(
      "be.visible",
    );
  },
);

Then(
  "je vois que cette session ne peut pas vérifier de demande d'authentification cross-device",
  function () {
    cy.contains("Session ProConnect introuvable").should("be.visible");
  },
);

Then("je vois que l'authentification cross-device est approuvée", function () {
  cy.contains("Votre session est active").should("be.visible");
});

Then("je vois une seule demande d'authentification cross-device", function () {
  cy.contains("h1", REVIEW_PAGE_TITLE).should("be.visible");
  cy.get("main [data-request-id]").should("have.length", 1);
  cy.get("main [data-request-id] time[data-local-date]")
    .invoke("text")
    .should("match", /^\d{2}\/\d{2}\/\d{4} à \d{2}:\d{2}$/);
});

Then(
  "je ne peux pas encore sélectionner la série d'emojis de la demande d'authentification cross-device",
  function () {
    cy.contains("h1", "Vérifiez votre session").should("be.visible");
    cy.contains("En attente de votre nouvel appareil").should("be.visible");
    cy.get(".xda-emoji-choice").should("not.be.visible");
    cy.contains("button", "Valider").should("not.be.visible");
  },
);

Then(
  "je peux sélectionner la série d'emojis de la demande d'authentification cross-device",
  function () {
    cy.contains("h1", "Vérifiez votre session").should("be.visible");
    cy.contains("En attente de votre nouvel appareil").should("not.be.visible");
    cy.contains(
      "Sélectionnez la série d'emojis affichée sur votre nouvel appareil",
    ).should("be.visible");
    cy.get(".xda-emoji-choice")
      .should("have.length", 2)
      .each((choice) => {
        cy.wrap(choice).should("be.visible");
        cy.wrap(choice).find(".xda-emoji").should("have.length", 5);
      });
    cy.contains("button", "Valider").should("be.visible");
    cy.contains("button", "Aucune de ces séries ne correspond").should(
      "be.visible",
    );
  },
);

const getEmojiSymbols = (container: JQuery<HTMLElement>): string =>
  container
    .find(".xda-emoji [aria-hidden]")
    .toArray()
    .map((symbol) => symbol.textContent.trim())
    .join("");

When("je mémorise les emojis de la XDA", function () {
  cy.get(".xda-emojis").should("be.visible");
  cy.get(".xda-emojis").then((emojis) =>
    cy.wrap(getEmojiSymbols(emojis)).as("xdaEmojis"),
  );
});

const selectEmojiChoice = (isDisplayedOnNewDevice: boolean): void => {
  cy.get<string>("@xdaEmojis").then((xdaEmojis) => {
    cy.get(".xda-emoji-choice").then((choices) => {
      const choice = choices
        .toArray()
        .find(
          (element) =>
            (getEmojiSymbols(Cypress.$(element)) === xdaEmojis) ===
            isDisplayedOnNewDevice,
        );
      cy.wrap(choice).find("label").click();
    });
  });
  cy.contains("button", "Valider").click();
};

When(
  "je sélectionne la série d'emojis affichée sur le nouvel appareil",
  function () {
    selectEmojiChoice(true);
  },
);

When(
  "je sélectionne une série d'emojis différente de celle du nouvel appareil",
  function () {
    selectEmojiChoice(false);
  },
);

Then(
  "je vois que la demande d'authentification cross-device est refusée car la série d'emojis sélectionnée ne correspond pas",
  function () {
    cy.location("pathname").should(
      "match",
      /^\/api\/v2\/cross-device-authentication-requests\/[0-9a-f]{24}$/,
    );
    cy.contains("h1", "Connexion refusée").should("be.visible");
    cy.contains(
      "La série choisie ne correspond pas à celle du nouvel appareil.",
    ).should("be.visible");
  },
);

Then("je vois que l'authentification cross-device est refusée", function () {
  cy.contains("h1", "Connexion refusée").should("be.visible");
  cy.contains(
    "La demande de connexion a été refusée depuis l'ordinateur RIE.",
  ).should("be.visible");
});

When("j'affiche les emojis de la XDA", function () {
  cy.intercept("POST", "**/cross-device-authentication-emojis-displayed/*").as(
    "emojisDisplayed",
  );
  cy.contains("button", "Afficher les emojis").click();
  cy.wait("@emojisDisplayed").its("response.statusCode").should("eq", 204);
});

Then("je vois uniquement les instructions de la XDA", function () {
  cy.contains("h1", XDA_PAGE_TITLE).should("be.visible");
  cy.contains("button", "Afficher les emojis").should("be.visible");
  cy.contains("h1", "Vérifier la série d'emojis").should("not.be.visible");
  cy.contains("En attente de connexion de l'ordinateur RIE").should(
    "not.be.visible",
  );
  cy.get(".xda-emojis").should("not.be.visible");
});

Then(
  "je vois que la vérification de la XDA attend l'ordinateur RIE",
  function () {
    cy.contains("h1", "Vérifier la série d'emojis").should("be.visible");
    cy.contains("En attente de connexion de l'ordinateur RIE").should(
      "be.visible",
    );
    cy.contains("h1", XDA_PAGE_TITLE).should("not.be.visible");
    cy.get(".xda-emojis").should("not.be.visible");
  },
);

Then("je vois les emojis de la XDA", function () {
  cy.contains("h1", "Vérifier la série d'emojis").should("be.visible");
  cy.contains("En attente de connexion de l'ordinateur RIE").should(
    "not.be.visible",
  );
  cy.get(".xda-emojis").should("be.visible");
  cy.get(".xda-emojis li").should("have.length", 5);
});

Then(
  "je vois que la demande d'authentification cross-device est approuvée sur l'ordinateur RIE",
  function () {
    cy.location("pathname").should(
      "match",
      /^\/api\/v2\/cross-device-authentication-requests\/[0-9a-f]{24}$/,
    );
    cy.contains("h1", "Session vérifiée").should("be.visible");
    cy.contains(
      "Vous pouvez à présent utiliser ProConnect sur votre autre appareil et fermer cette fenêtre.",
    ).should("be.visible");
  },
);

Then("je ne vois aucune demande d'authentification cross-device", function () {
  cy.contains("Aucune demande de connexion en cours.").should("be.visible");
});

Then(
  "un e-mail de vérification d'appareil a été envoyé à {string}",
  function (email: string) {
    cy.maildevGetMessageBySubject(
      "Test - Connexion via un appareil vérifié",
    ).then((message) => {
      expect(message.to.map(({ address }) => address)).to.deep.equal([email]);
      expect(message.html).to.contain(
        'href="https://fsa1-low.docker.dev-franceconnect.fr/xda"',
      );
    });
  },
);

When("je copie le lien contenu dans l'e-mail", function () {
  cy.maildevGetMessageBySubject(
    "Test - Connexion via un appareil vérifié",
  ).then((message) => {
    const link = new DOMParser()
      .parseFromString(message.html, "text/html")
      .querySelector("a[href]")
      .getAttribute("href");
    cy.wrap(link).as("xdaEmailLink");
  });
});

// The browser follows the redirects itself: with cy.visit, the cookies restored
// when switching browsers are lost when the redirects overwrite them
const visitCopiedLink = (): void => {
  cy.get<string>("@xdaEmailLink").then((url) =>
    cy.window().then((win) => {
      win.location.href = url;
    }),
  );
};

When("j'accède au lien copié", visitCopiedLink);

When("depuis le navigateur RIE, j'accède au lien copié", function () {
  useSimulatedBrowser("RIE");
  visitCopiedLink();
});
