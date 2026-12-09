import { Test, TestingModule } from "@nestjs/testing";

import { ConfigService } from "#libs/config";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import { IdentityProviderMetadata } from "#libs/oidc";

import { getConfigMock } from "#mocks/config";
import { getLoggerMock } from "#mocks/logger";

import { InvalidEmailDomainException } from "../exceptions";
import { CoreFcaService } from "./core-fca.service";

describe("CoreFcaService", () => {
  let service: CoreFcaService;

  const configServiceMock = getConfigMock();

  const spIdMock = "spIdMockValue";

  const loggerMock = getLoggerMock();

  const identityProviderMock = {
    getById: jest.fn(),
    getList: jest.fn(),
    getIdpsByEmail: jest.fn(),
    getDomainFromEmail: jest.fn(),
  };

  const identityProviderMockResponse = {
    name: "nameMockValue",
    title: "titleMockValue",
    active: true,
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.restoreAllMocks();

    const app: TestingModule = await Test.createTestingModule({
      providers: [
        CoreFcaService,
        ConfigService,
        IdentityProviderAdapterMongoService,
        LoggerService,
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configServiceMock)
      .overrideProvider(IdentityProviderAdapterMongoService)
      .useValue(identityProviderMock)
      .overrideProvider(LoggerService)
      .useValue(loggerMock)
      .compile();

    service = app.get<CoreFcaService>(CoreFcaService);

    identityProviderMock.getById.mockResolvedValue(
      identityProviderMockResponse,
    );
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("ensureEmailIsAuthorizedForSp", () => {
    it("should return nothing if spAuthorizedAttachedEmailDomainsConfigs is empty", () => {
      // Given
      configServiceMock.get.mockReturnValueOnce({
        spAuthorizedAttachedEmailDomainsConfigs: [],
      });

      // When / Then
      expect(() =>
        service["ensureEmailIsAuthorizedForSp"](spIdMock, "any-email@mail.fr"),
      ).not.toThrow();
    });

    it("should return nothing if spAuthorizedAttachedEmailDomainsConfigs is not empty but no config is found for the current sp", () => {
      // Given
      configServiceMock.get.mockReturnValueOnce({
        spAuthorizedAttachedEmailDomainsConfigs: [
          {
            spId: "sp1",
            spName: "Barad-Dur",
            spContact: "sauron@palantir.morgoth",
            authorizedAttachedEmailDomains: ["mordor.orc"],
          },
        ],
      });

      // When / Then
      expect(() =>
        service["ensureEmailIsAuthorizedForSp"](spIdMock, "frodo@shire.ho"),
      ).not.toThrow();
    });

    it("should throw an error if the email is not authorized", () => {
      // Given
      configServiceMock.get.mockReturnValueOnce({
        spAuthorizedAttachedEmailDomainsConfigs: [
          {
            spId: spIdMock,
            spName: "Barad-Dur",
            spContact: "sauron@palantir.morgoth",
            authorizedAttachedEmailDomains: ["mordor.orc"],
          },
        ],
      });

      // When / Then
      expect(() =>
        service["ensureEmailIsAuthorizedForSp"](
          spIdMock,
          "galadriel@lorien.elve",
        ),
      ).toThrow();
    });

    it("should return nothing if the email is authorized", () => {
      configServiceMock.get.mockReturnValueOnce({
        spAuthorizedAttachedEmailDomainsConfigs: [
          {
            spId: spIdMock,
            spName: "Barad-Dur",
            spContact: "sauron@palantir.morgoth",
            authorizedAttachedEmailDomains: ["mordor.orc"],
          },
        ],
      });

      identityProviderMock.getDomainFromEmail.mockReturnValueOnce("mordor.orc");

      expect(() =>
        service["ensureEmailIsAuthorizedForSp"](spIdMock, "gollum@mordor.orc"),
      ).not.toThrow();
    });
  });

  describe("hasDefaultIdp", () => {
    it("should return true if defaultIdpId is configured and exists in the IdP list", () => {
      // Given
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "defaultIdp",
      });

      identityProviderMock.getList.mockResolvedValue([
        { uid: "idp1" },
        { uid: "defaultIdp" },
        { uid: "idp2" },
      ]);

      // When
      const result = service.hasDefaultIdp(["idp1", "defaultIdp", "idp2"]);

      // Then
      expect(result).toBe(true);
    });

    it("should return false if defaultIdpId is not selected", () => {
      // Given
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "defaultIdp",
      });

      identityProviderMock.getList.mockResolvedValue([
        { uid: "idp1" },
        { uid: "defaultIdp" },
        { uid: "idp2" },
      ]);

      // When
      const result = service.hasDefaultIdp(["idp1", "idp2"]);

      // Then
      expect(result).toBe(false);
    });

    it("should return false if defaultIdpId is not configured", () => {
      // Given
      configServiceMock.get.mockReturnValue({});

      identityProviderMock.getList.mockResolvedValue([
        { uid: "idp1" },
        { uid: "idp2" },
      ]);

      // When
      const result = service.hasDefaultIdp(["idp1", "idp2", "defaultIdp"]);

      // Then
      expect(result).toBe(false);
    });
  });

  describe("isIpOnRie", () => {
    it("should return true if the IP is within the RIE IP ranges", () => {
      // Given
      configServiceMock.get.mockReturnValue({
        rieIpRanges: ["192.168.1.0/24"],
      });

      // When
      const result = service.isIpOnRie("192.168.1.42");

      // Then
      expect(result).toBe(true);
    });

    it("should return false if the IP is not within the RIE IP ranges", () => {
      // Given
      configServiceMock.get.mockReturnValue({
        rieIpRanges: ["192.168.1.0/24"],
      });

      // When
      const result = service.isIpOnRie("192.168.2.42");

      // Then
      expect(result).toBe(false);
    });

    it("should return false if no IP is provided", () => {
      // When
      const result = service.isIpOnRie(undefined);

      // Then
      expect(result).toBe(false);
    });
  });

  describe("computeIsIdpOnlyAccessibleThroughRIE", () => {
    it("should return true if the idp is only accessible through RIE", async () => {
      // Given
      const idpId = "idp1";
      identityProviderMock.getById.mockResolvedValueOnce({
        useTheHyyyperbridge: true,
      });

      // When
      const result = await service.computeIsIdpOnlyAccessibleThroughRIE(idpId);

      // Then
      expect(result).toBe(true);
    });

    it("should return false if the idp is not only accessible through RIE", async () => {
      // Given
      const idpId = "idp1";
      identityProviderMock.getById.mockResolvedValueOnce({
        useTheHyyyperbridge: false,
      });

      // When
      const result = await service.computeIsIdpOnlyAccessibleThroughRIE(idpId);

      // Then
      expect(result).toBe(false);
    });
  });

  describe("selectIdpsFromEmail", () => {
    it("should return the default idp if no idp is mapped", async () => {
      // Given
      const mockDefaultIdp = {
        uid: "default-idp",
      } as unknown as IdentityProviderMetadata;

      configServiceMock.get.mockReturnValue({
        defaultIdpId: "default-idp",
        spAuthorizedAttachedEmailDomainsConfigs: [],
        idpRoutingForcingEmailSuffix: "+proconnect",
      });

      identityProviderMock.getDomainFromEmail.mockReturnValueOnce(
        "hogwarts.uk",
      );
      identityProviderMock.getById.mockResolvedValueOnce(mockDefaultIdp);
      identityProviderMock.getIdpsByEmail.mockResolvedValueOnce([]);

      // When
      const response = await service.selectIdpsFromEmail("hogwarts.uk");

      // Then
      expect(response).toEqual([mockDefaultIdp]);
    });

    it("should return no idps if no idp is mapped for attached email domain and no default idp is set", async () => {
      // Given
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "",
        idpRoutingForcingEmailSuffix: "+proconnect",
      });

      identityProviderMock.getDomainFromEmail.mockReturnValueOnce(
        "hogwarts.uk",
      );
      identityProviderMock.getIdpsByEmail.mockResolvedValueOnce([]);

      // When
      const response = await service.selectIdpsFromEmail("hogwarts.uk");

      // Then
      expect(response).toEqual([]);
    });

    it("should return the idps mapped", async () => {
      // Given
      configServiceMock.get.mockReturnValueOnce({
        defaultIdpId: "default-idp",
        idpRoutingForcingEmailSuffix: "+proconnect",
      });

      const idpsList = [
        {
          uid: "idp1",
          isRoutingEnabled: true,
        },
        {
          uid: "idp2",
          isRoutingEnabled: true,
        },
      ];

      identityProviderMock.getDomainFromEmail.mockReturnValueOnce(
        "hogwarts.uk",
      );
      identityProviderMock.getIdpsByEmail.mockResolvedValueOnce(idpsList);

      // When
      const response = await service.selectIdpsFromEmail("hogwarts.uk");

      // Then
      expect(response).toEqual(idpsList);
    });

    it("should return the idps mapped and filter those with routing disabled", async () => {
      // Given
      configServiceMock.get.mockReturnValueOnce({
        defaultIdpId: "default-idp",
        idpRoutingForcingEmailSuffix: "+proconnect",
      });

      const idpsList = [
        {
          uid: "idp1",
          isRoutingEnabled: true,
        },
        {
          uid: "idp2",
          isRoutingEnabled: false,
        },
      ];

      identityProviderMock.getDomainFromEmail.mockReturnValueOnce(
        "hogwarts.uk",
      );
      identityProviderMock.getIdpsByEmail.mockResolvedValueOnce(idpsList);

      // When
      const response = await service.selectIdpsFromEmail("hogwarts.uk");

      // Then
      expect(response).toEqual([idpsList[0]]);
    });

    it("should return the idps mapped even with routing disabled if the email is a passe-droit", async () => {
      // Given
      configServiceMock.get.mockReturnValueOnce({
        defaultIdpId: "default-idp",
        idpRoutingForcingEmailSuffix: "+proconnect",
      });

      const idpsList = [
        {
          uid: "idp1",
          isRoutingEnabled: true,
        },
        {
          uid: "idp2",
          isRoutingEnabled: false,
        },
      ];

      identityProviderMock.getDomainFromEmail.mockReturnValueOnce(
        "hogwarts.uk",
      );
      identityProviderMock.getIdpsByEmail.mockResolvedValueOnce(idpsList);

      // When
      const response = await service.selectIdpsFromEmail(
        "hermione.granger+proconnect@hogwarts.uk",
      );

      // Then
      expect(response).toEqual(idpsList);
    });

    it("should not return the idps mapped with routing disabled if the email is a wrong configured passe-droit", async () => {
      // Given
      configServiceMock.get.mockReturnValueOnce({
        defaultIdpId: "default-idp",
        idpRoutingForcingEmailSuffix: "+proconnect",
      });

      const idpsList = [
        {
          uid: "idp1",
          isRoutingEnabled: true,
        },
        {
          uid: "idp2",
          isRoutingEnabled: false,
        },
      ];

      identityProviderMock.getDomainFromEmail.mockReturnValueOnce(
        "hogwarts.uk",
      );
      identityProviderMock.getIdpsByEmail.mockResolvedValueOnce(idpsList);

      // When
      const response = await service.selectIdpsFromEmail(
        "hermione.granger+proconnect.not-at-the-end@hogwarts.uk",
      );

      // Then
      expect(response).toEqual([idpsList[0]]);
    });
  });

  describe("ensureIdpCanServeThisEmail", () => {
    beforeEach(() => {
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "default-idp",
        supportEmail: "support@example.com",
      });
      identityProviderMock.getDomainFromEmail.mockReturnValue("hogwarts.uk");
    });

    it("should not throw if idp can serve email domain", async () => {
      identityProviderMock.getById.mockResolvedValueOnce({
        uid: "idp1",
        attachedEmailDomains: ["hogwarts.uk"],
      });

      const res = await service.ensureIdpCanServeThisEmail(
        "idp1",
        "hermione.granger@hogwarts.uk",
      );

      expect(res).toBeUndefined();
    });

    it("should not throw when domain is listed in extraDomainList", async () => {
      identityProviderMock.getById.mockResolvedValueOnce({
        uid: "idp1",
        attachedEmailDomains: ["domain1.fr", "domain1bis.fr"],
        extraAcceptedEmailDomains: ["hogwarts.uk"],
      });

      const res = await service.ensureIdpCanServeThisEmail(
        "idp1",
        "hermione.granger@hogwarts.uk",
      );

      expect(res).toBeUndefined();
      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "extra_accepted_email_domain",
      });
    });

    it("should not throw when using default attached email domain", async () => {
      identityProviderMock.getById.mockResolvedValueOnce({
        uid: "default-idp",
        attachedEmailDomains: ["domain1.fr"],
      });

      const res = await service.ensureIdpCanServeThisEmail(
        "default-idp",
        "hermione.granger@hogwarts.uk",
      );

      expect(res).toBeUndefined();
    });

    it("should not throw when unlisted email domains are accepted by the feature flag", async () => {
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "default-idp",
        acceptUnlistedEmailDomains: true,
      });
      identityProviderMock.getById.mockResolvedValueOnce({
        uid: "idp1",
        attachedEmailDomains: ["domain1.fr"],
      });

      const res = await service.ensureIdpCanServeThisEmail(
        "idp1",
        "hermione.granger@hogwarts.uk",
      );

      expect(res).toBeUndefined();
      expect(loggerMock.warn).toHaveBeenCalledWith({
        code: "unlisted_email_domain_accepted_by_flag",
      });
    });

    it("should throw when none of the above conditions is fulfilled", async () => {
      identityProviderMock.getById.mockResolvedValueOnce({
        uid: "idp1",
        attachedEmailDomains: ["domain1.fr"],
      });

      await expect(
        service.ensureIdpCanServeThisEmail(
          "idp1",
          "hermione.granger@hogwarts.uk",
        ),
      ).rejects.toThrow(InvalidEmailDomainException);
    });
  });

  describe("getSortedDisplayableIdentityProviders", () => {
    it("should sort providers by title alphabetically with the default IdP at the end of the list", () => {
      // Given
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "idp2",
      });

      const identityProviders = [
        { uid: "idp1", title: "Zeta" },
        { uid: "idp2", title: "Alpha" },
        { uid: "idp3", title: "Beta" },
      ] as unknown as IdentityProviderMetadata[];

      // When
      const sortedProviders =
        service.getSortedDisplayableIdentityProviders(identityProviders);

      // Then
      expect(sortedProviders).toEqual([
        { uid: "idp3", title: "Beta" },
        { uid: "idp1", title: "Zeta" },
        { uid: "idp2", title: "Autre (via ProConnect Identité)" },
      ]);
    });

    it("should handle empty identity provider list", () => {
      // Given
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "idp2",
      });

      const identityProviders: IdentityProviderMetadata[] = [];

      // When
      const sortedProviders =
        service.getSortedDisplayableIdentityProviders(identityProviders);

      // Then
      expect(sortedProviders).toEqual([]);
    });

    it('should convert default idp title to "Autre (via ProConnect Identité)"', () => {
      // Given
      configServiceMock.get.mockReturnValue({
        defaultIdpId: "idp1",
      });

      const identityProviders = [
        { uid: "idp1", title: "Original Title" },
      ] as unknown as IdentityProviderMetadata[];

      // When
      const sortedProviders =
        service.getSortedDisplayableIdentityProviders(identityProviders);

      // Then
      expect(sortedProviders).toEqual([
        { uid: "idp1", title: "Autre (via ProConnect Identité)" },
      ]);
    });
  });
});
