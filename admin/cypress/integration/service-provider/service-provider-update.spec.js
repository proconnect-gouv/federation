import { USER_OPERATOR, USER_PASS } from "../../support/constants";
import { createServiceProvider } from "./service-provider-create.utils";

const BASE_URL = Cypress.config("baseUrl");

const configuration = {};

describe("update a service-provider", () => {
  before(() => {
    Cypress.session.clearAllSavedSessions();
    cy.resetEnv("mongo");
  });
  beforeEach(() => {
    cy.clearBusinessLog();

    cy.login(USER_OPERATOR, USER_PASS);
  });

  describe("first step: create a Service Provider", () => {
    it("Should be able to add a sp ( all ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = {
        name: "MyFirstFSCypress",
        redirectUri: "https://url.com",
        redirectUriLogout: "https://url.com/logout",
      };

      // Action
      createServiceProvider(sp, mockConfig);

      // Assert
      cy.url().should("eq", `${BASE_URL}/service-provider`);
      cy.contains(
        `Le fournisseur de service MyFirstFSCypress a été créé avec succès !`,
      );
    });
  });

  describe("Second step: update the Service Provider", () => {
    it("Should display the client id as plain text", () => {
      // Arrange
      const spName = "MyFirstFSCypress";

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains("tr.fs", spName)
        .find("a.key")
        .invoke("text")
        .then((clientId) => {
          cy.contains("tr.fs", spName).find(`a[id^="provider-"]`).click();

          // Assert
          cy.get("#key").should("have.text", clientId.trim());
          cy.get("#key").should("not.match", "input");
        });
    });

    it('Should select "openid" if any other scope is checked and now display "openid" as disabled', () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = {
        name: "MyFirstFSCypress",
        redirectUri: "https://url.com",
        redirectUriLogout: "https://url.com/logout",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`${sp.name}`).should("be.visible").click();

      cy.formFill(sp, mockConfig);

      cy.get('[id="scope-given_name"]').check("given_name", { force: true });

      cy.get('[type="radio"]').check("public", { force: true });

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.formControl(sp);
      cy.get("#scope-openid").should("be.checked");
      cy.get("#scope-openid").should("be.disabled");
      cy.get("#scope-given_name").should("be.checked");

      cy.url().should("match", /\/service-provider\/[a-z0-9]{24}$/);
      cy.contains(
        `Le fournisseur de service ${sp.name} a été modifié avec succès !`,
      );
    });

    it("Should be able to update a sp ( all ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = {
        name: "MyFirstFSCypress",
        redirectUri: "https://url.com",
        redirectUriLogout: "https://url.com/logout",
        scopes: ["openid"],
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`${sp.name}`).should("be.visible").click();

      cy.formFill(sp, mockConfig);
      cy.get('[id="scope-openid"]').check("openid", { force: true });

      cy.get('[type="radio"]').check("public", { force: true });

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.formControl(sp);
      cy.get("#scope-openid").should("be.checked");

      cy.url().should("match", /\/service-provider\/[a-z0-9]{24}$/);
      cy.contains(
        `Le fournisseur de service ${sp.name} a été modifié avec succès !`,
      );
    });

    it("Should be able to update a sp ( name with special chars ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = { name: "MyFirstFSCypress with 42 : ÉçïœâùÆ/ÙÈ.com+2 & ee" };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypress`).should("be.visible").click();

      // Fill in form
      cy.formFill(sp, mockConfig);

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.formControl(sp);

      cy.contains(
        `Le fournisseur de service ${sp.name} a été modifié avec succès !`,
      );
    });

    it("Should be able to update a sp ( name ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = { name: "MyFirstFSCypressModificate" };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypress`).should("be.visible").click();

      // Fill in form
      cy.formFill(sp, mockConfig);

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.formControl(sp);

      cy.contains(
        `Le fournisseur de service ${sp.name} a été modifié avec succès !`,
      );
    });

    it("Should be able to update a sp ( urlRedirectUri: one entry ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = { redirectUri: "https://urlModificate.com" };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypressModificate`).should("be.visible").click();

      cy.formFill(sp, mockConfig);

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(
        `Le fournisseur de service MyFirstFSCypressModificate a été modifié avec succès !`,
      );
      cy.formControl(sp);
    });

    it("Should be able to update a sp ( urlRedirectUri: multiple entries) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = {
        redirectUri: "https://urlModificate.com\nhttps://urlModificate.com",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypress`).should("be.visible").click();

      cy.formFill(sp, mockConfig);

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(
        `Le fournisseur de service MyFirstFSCypressModificate a été modifié avec succès !`,
      );
      cy.formControl(sp);
    });

    it("Should be able to update a sp with empty field except name ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = {
        name: "MyFirstFSCypressModificate",
        redirectUri: "",
        redirectUriLogout: "",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypressModificate`).should("be.visible").click();

      cy.formFill(sp, mockConfig);

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(
        `Le fournisseur de service MyFirstFSCypressModificate a été modifié avec succès !`,
      );
      cy.formControl(sp);
    });

    it("Should not be able to update a sp with an error( name ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        typeEvent: true,
        totp: true,
      };

      const sp = { name: 'My Service Provider <scrip>alert("");</script>' };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypressModificate`).should("be.visible").click();

      cy.get("#fs-form").within(() => {
        cy.formFill(sp, mockConfig);
      });

      // Assert
      cy.contains(
        `Veuillez mettre un nom valide ( majuscule, minuscule, nombres et '.:_/!+- [espace] )`,
      );
    });

    it("Should not be able to update a sp with an error( redirectUriLogout ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        typeEvent: true,
        totp: true,
      };

      const sp = { redirectUriLogout: "**" };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypressModificate`).should("be.visible").click();

      cy.get("#fs-form").within(() => {
        cy.formFill(sp, mockConfig);
      });

      // Assert
      cy.contains(
        `Veuillez mettre une URL valide ( Ex: https://urlvalide.com/ )`,
      );
    });

    it("Should not be able to update a sp with an error( redirectUri ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        typeEvent: true,
        totp: true,
      };

      const sp = { redirectUri: "**" };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypressModificate`).should("be.visible").click();

      cy.get("#fs-form").within(() => {
        cy.formFill(sp, mockConfig);
      });
      // Assert
      cy.contains(
        `Veuillez mettre une URL valide ( Ex: https://urlvalide.com/ )`,
      );
    });

    it("Should be able to update a sp ( scopes ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = {
        name: "MyFirstFSCypressModificate",
        redirectUri: "https://url.com",
        redirectUriLogout: "https://url.com/logout",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypress`).should("be.visible").click();

      cy.formFill(sp, mockConfig);
      cy.get("#scope-email").uncheck();
      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(
        `Le fournisseur de service MyFirstFSCypressModificate a été modifié avec succès !`,
      );

      cy.contains("openid");
      cy.get("#scope-email").should("be.visible");
      cy.get("#scope-email").should("not.have.class", "checked");

      cy.formControl(sp);
    });

    it("Should be able to update a sp ( collaborators ) ", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = {
        collaborators: "user1@yopmail.com\nuser2@yopmail.com",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypressModificate`).should("be.visible").click();

      cy.formFill(sp, mockConfig);
      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(
        `Le fournisseur de service MyFirstFSCypressModificate a été modifié avec succès !`,
      );

      cy.get("#collaborators").should("be.visible");
      cy.get("#collaborators").should("not.have.class", "checked");

      cy.formControl(sp);
    });

    it("Should be able to change a sp into a resource server", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const resourceServerData = {
        introspection_signed_response_alg: "ES256",
        response_types: "code",
        grant_types: "authorization_code\nrefresh_token",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypress`).should("be.visible").click();

      cy.contains("Configuration Serveur de ressources").click();

      cy.formFill(resourceServerData, mockConfig);
      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(
        `Le fournisseur de service MyFirstFSCypressModificate a été modifié avec succès !`,
      );

      cy.formControl(resourceServerData);
    });

    it("Should keep XDA enabled after saving and reloading a sp", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: true,
      };

      const sp = { name: "MyFirstFSCypressModificate" };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypressModificate`).should("be.visible").click();

      cy.get("#open-custom-configuration").click();
      cy.get("#isXdaEnabledTrue").check();

      cy.formFill(sp, mockConfig);
      cy.get('form[name="fs-form"] button[type="submit"]').click();

      cy.contains(
        `Le fournisseur de service MyFirstFSCypressModificate a été modifié avec succès !`,
      );
      cy.reload();

      // Assert
      cy.get("#isXdaEnabledTrue").should("be.checked");
      cy.get("#isXdaEnabledFalse").should("not.be.checked");
    });

    it("Should not be able to update a sp if TOTP is empty", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: undefined,
      };

      const sp = {
        name: "MyFirstFSCypress",
        redirectUri: "https://url.com",
        redirectUriLogout: "https://url.com/logout",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypress`).should("be.visible").click();

      cy.get("#fs-form").within(() => {
        cy.formFill(sp, mockConfig);
      });

      cy.get('[type="radio"]').check("public", { force: true });
      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(`Veuillez mettre un code TOTP valide.`);
    });

    it("Should not be able to update a sp if TOTP is wrong", () => {
      // Arrange
      const mockConfig = {
        ...configuration,
        totp: false,
      };

      const sp = {
        name: "MyFirstFSCypress",
        redirectUri: "https://url.com",
        redirectUriLogout: "https://url.com/logout",
      };

      // Action
      cy.visit(`/service-provider?page=1&limit=9000`);

      cy.contains(`MyFirstFSCypress`).should("be.visible").click();

      cy.get("#fs-form").within(() => {
        cy.formFill(sp, mockConfig);
      });

      cy.get('form[name="fs-form"] button[type="submit"]').click();

      // Assert
      cy.contains(`Le TOTP saisi n'est pas valide`);
    });
  });
});
