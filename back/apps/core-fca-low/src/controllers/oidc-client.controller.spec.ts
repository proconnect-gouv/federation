import { AccountFcaService } from "#libs/account-fca";
import { validateDto } from "#libs/common";
import { ConfigService } from "#libs/config";
import { CsrfService } from "#libs/csrf";
import { LoggerService } from "#libs/logger";
import { OidcClientService } from "#libs/oidc-client";
import { ServiceProviderAdapterMongoService } from "#libs/service-provider-adapter-mongo";
import { ISessionService, SessionService } from "#libs/session";
import { getLoggerMock } from "#mocks/logger";
import { Test, TestingModule } from "@nestjs/testing";
import { type Request, type Response } from "express";
import { AfterRedirectToIdpWithEmailSessionDto, UserSession } from "../dto";
import { AfterRedirectToRieWarningSessionDto } from "../dto/user-session/after-redirect-to-rie-warning-session.dto";
import {
  CoreFcaControllerService,
  CoreFcaService,
  IdentitySanitizer,
} from "../services";
import { OidcClientController } from "./oidc-client.controller";

jest.mock("#libs/common", () => ({
  ...jest.requireActual("#libs/common"),
  validateDto: jest.fn(),
}));

describe("OidcClientController", () => {
  let controller: OidcClientController;

  // Mocks for injected services
  let accountService: any;
  let configService: any;
  let logger: any;
  let oidcClient: any;
  let coreFcaControllerService: any;
  let coreFcaService: any;
  let sessionService: any;
  let sanitizer: any;
  let csrfService: any;
  let serviceProvider: any;

  beforeEach(async () => {
    accountService = {
      getOrCreateAccount: jest.fn(),
    };
    configService = {
      get: jest.fn().mockImplementation((key: string) => {
        switch (key) {
          case "OidcClient":
            return { scope: "openid email" };
          case "App":
            return { urlPrefix: "/app" };
          case "ApiEntreprise":
            return { featureFetchOrganizationData: true };
        }
      }),
    };
    logger = getLoggerMock();
    oidcClient = {
      getToken: jest.fn(),
      getUserinfo: jest.fn(),
      getEndSessionUrl: jest.fn(),
    };
    coreFcaControllerService = {
      redirectToIdpWithIdpId: jest.fn(),
      redirectToIdpWithEmail: jest.fn(),
    };
    coreFcaService = {
      isIpOnRie: jest.fn(),
      computeIsIdpOnlyAccessibleThroughRIE: jest.fn(),
      hasDefaultIdp: jest.fn(),
      ensureIdpCanServeThisEmail: jest.fn(),
      selectIdpsFromEmail: jest.fn(),
      getSortedDisplayableIdentityProviders: jest.fn(),
      safelyGetExistingAndEnabledIdp: jest.fn(),
    };
    sessionService = {
      set: jest.fn(),
      get: jest.fn(),
      destroy: jest.fn(),
      duplicate: jest.fn(),
    };
    sanitizer = {
      getValidatedIdentityFromIdp: jest.fn(),
      transformIdentity: jest.fn(),
    };
    csrfService = { getOrCreate: jest.fn() };
    serviceProvider = { getById: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [OidcClientController],
      providers: [
        AccountFcaService,
        ConfigService,
        LoggerService,
        OidcClientService,
        CoreFcaControllerService,
        CoreFcaService,
        SessionService,
        IdentitySanitizer,
        CsrfService,
        ServiceProviderAdapterMongoService,
      ],
    })
      .overrideProvider(AccountFcaService)
      .useValue(accountService)
      .overrideProvider(ConfigService)
      .useValue(configService)
      .overrideProvider(LoggerService)
      .useValue(logger)
      .overrideProvider(OidcClientService)
      .useValue(oidcClient)
      .overrideProvider(CoreFcaControllerService)
      .useValue(coreFcaControllerService)
      .overrideProvider(CoreFcaService)
      .useValue(coreFcaService)
      .overrideProvider(SessionService)
      .useValue(sessionService)
      .overrideProvider(IdentitySanitizer)
      .useValue(sanitizer)
      .overrideProvider(CsrfService)
      .useValue(csrfService)
      .overrideProvider(ServiceProviderAdapterMongoService)
      .useValue(serviceProvider)
      .compile();

    controller = module.get<OidcClientController>(OidcClientController);
    jest.clearAllMocks();
    (validateDto as jest.Mock).mockReset();

    coreFcaService.safelyGetExistingAndEnabledIdp.mockReturnValue({
      isEntraID: false,
    });
  });

  describe("getIdentityProviderSelection", () => {
    it("should render the identity provider selection view with proper response", async () => {
      const res = { render: jest.fn() };
      const email = "user@example.com";
      const userSession = {
        get: jest.fn().mockReturnValue({ idpLoginHint: email }),
      } as unknown as ISessionService<AfterRedirectToIdpWithEmailSessionDto>;

      const providers = [
        { title: "Provider One", uid: "idp1" },
        { title: "Autre", uid: "default-idp" },
      ];
      coreFcaService.selectIdpsFromEmail.mockResolvedValueOnce(providers);
      coreFcaService.hasDefaultIdp.mockReturnValue(true);

      configService.get.mockReturnValue({
        defaultIdpId: "default-idp",
        scope: "openid",
      });
      csrfService.getOrCreate.mockReturnValue("csrf-token");
      coreFcaService.getSortedDisplayableIdentityProviders.mockReturnValueOnce(
        providers,
      );

      await controller.getIdentityProviderSelection(
        res as unknown as Response,
        userSession,
      );

      expect(res.render).toHaveBeenCalledWith("identity-provider-selection", {
        csrfToken: "csrf-token",
        identityProviders: providers,
        hasDefaultIdp: true,
      });

      expect(csrfService.getOrCreate).toHaveBeenCalled();
    });
  });

  describe("postIdentityProviderSelection", () => {
    let req: any;
    let res: Partial<Response>;

    beforeEach(() => {
      req = {};
      res = { redirect: jest.fn() } as Partial<Response>;
    });

    it("should redirect to selected idp when identityProviderUid is provided", async () => {
      const body = { identityProviderUid: "idp123" } as any;

      await controller.postIdentityProviderSelection(
        req as Request,
        res as Response,
        body,
      );

      expect(
        coreFcaControllerService.redirectToIdpWithIdpId,
      ).toHaveBeenCalledWith(req, res, "idp123");
    });
  });

  describe("getRieIdpWarning", () => {
    let res: Response;
    let userSession: ISessionService<AfterRedirectToRieWarningSessionDto>;

    beforeEach(() => {
      res = {
        render: jest.fn(),
      } as unknown as Response;
      userSession = {
        get: jest.fn().mockReturnValue({ idpName: "IdP Name", spId: "sp123" }),
      } as unknown as ISessionService<AfterRedirectToRieWarningSessionDto>;
      csrfService.getOrCreate.mockReturnValue("csrf-token");
    });

    it("should render the RIE IdP warning page with cross device authentication enabled", async () => {
      serviceProvider.getById.mockResolvedValue({ isXdaEnabled: true });

      await controller.getRieIdpWarning(res, userSession);

      expect(serviceProvider.getById).toHaveBeenCalledWith("sp123");
      expect(res.render).toHaveBeenCalledWith("rie-idp-warning", {
        csrfToken: expect.any(String),
        idpName: "IdP Name",
        isXdaEnabled: true,
      });
    });
  });

  describe("postRieIdpWarning", () => {
    it("should handle the POST request for RIE IdP warning", async () => {
      const res = {
        redirect: jest.fn(),
      } as unknown as Response;

      let userSession = {
        get: jest.fn().mockReturnValue({
          idpAuthorizationUrl: "https://idp.example.com/authorize",
        }),
      } as unknown as ISessionService<AfterRedirectToRieWarningSessionDto>;

      await controller.postProceedToIdp(res, userSession);

      expect(res.redirect).toHaveBeenCalledWith(
        "https://idp.example.com/authorize",
      );
    });
  });

  describe("getOidcCallback", () => {
    let req: Partial<Request>;
    let res: Partial<Response>;
    let userSession: any;
    const sessionData = {
      idpId: "idp123",
      idpNonce: "nonce123",
      idpState: "state123",
      interactionId: "interaction123",
      spId: "sp123",
      spName: "SP Name",
      idpLoginHint: "user@example.com",
    };

    beforeEach(() => {
      req = {};
      res = {
        redirect: jest.fn(),
        status: jest.fn(),
        render: jest.fn(),
      } as Partial<Response>;
      accountService.getOrCreateAccount.mockResolvedValue({ id: "123" });
      userSession = {
        duplicate: jest.fn().mockResolvedValue(undefined),
        get: jest.fn().mockReturnValue(sessionData),
        set: jest.fn(),
      };
      logger.track.mockResolvedValue(undefined);
      oidcClient.getToken.mockResolvedValue({
        accessToken: "access-token",
        idToken: "id-token",
        claims: {
          acr: "acr-value",
          amr: "amr-value",
        },
      });
      oidcClient.getUserinfo.mockResolvedValue({
        email: "user@example.com",
        sub: "sub123",
      });
      (validateDto as jest.Mock).mockResolvedValue([]);
      coreFcaService["ensureIdpCanServeThisEmail"].mockResolvedValue(true);
      sanitizer.getValidatedIdentityFromIdp.mockResolvedValue({
        email: "user@example.com",
        sub: "sub123",
      });
      sanitizer.transformIdentity.mockResolvedValue({ given_name: "John" });
      accountService.getOrCreateAccount.mockResolvedValue({
        sub: "accountSub",
      });
    });

    it("should log false-negative-rie-access when IdP is only accessible through RIE and browser IP is not on RIE", async () => {
      coreFcaService.isIpOnRie.mockReturnValue(false);
      coreFcaService.computeIsIdpOnlyAccessibleThroughRIE.mockResolvedValue(
        true,
      );

      await controller.getOidcCallback(
        req as Request,
        res as Response,
        userSession,
      );

      expect(logger.info).toHaveBeenCalledWith({
        code: "false-negative-rie-access",
      });
    });
  });

  describe("getOidcLogoutCallback", () => {
    it("should track session termination, destroy the session and render the logout form", () => {
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSession = {
        get: jest.fn().mockReturnValue({}),
      } as unknown as ISessionService<UserSession>;
      controller.getOidcLogoutCallback(res, userSession);

      expect(res.redirect).toHaveBeenCalled();
    });

    it("should append redirection url if params are stored in session", () => {
      const res = { redirect: jest.fn() } as unknown as Response;
      const userSession = {
        get: jest.fn().mockReturnValue("jean"),
      } as unknown as ISessionService<UserSession>;
      controller.getOidcLogoutCallback(res, userSession);

      expect(res.redirect).toHaveBeenCalledWith(
        "/app/session/end?from_idp=true&jean",
      );
    });
  });
});
