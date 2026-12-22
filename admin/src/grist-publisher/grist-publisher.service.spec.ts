import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "nestjs-config";
import { identityProviderFactory } from "../identity-provider/fixtures";
import { LoggerService } from "../logger/logger.service";
import { serviceProviderFactory } from "../service-provider/fixtures";
import { GristPublisherService } from "./grist-publisher.service";

describe("GristPublisherService", () => {
  let service: GristPublisherService;
  let configService: ConfigService;
  let loggerService: LoggerService;

  const baseMockGristConfig = {
    gristDomain: "test.grist.com",
    gristDocId: "test-doc-id",
    gristApiKey: "test-api-key",
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GristPublisherService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(baseMockGristConfig),
          },
        },
        {
          provide: LoggerService,
          useValue: {
            error: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<GristPublisherService>(GristPublisherService);
    configService = module.get<ConfigService>(ConfigService);
    loggerService = module.get<LoggerService>(LoggerService);

    loggerService.info = jest.fn();

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({}),
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("publishIdentityProviders", () => {
    it("should skip publication when Grist domain is not configured", async () => {
      (configService.get as jest.Mock).mockReturnValue({});

      await expect(service.publishIdentityProviders([])).resolves.toEqual({
        ok: true,
      });
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should return false when Grist records response does not contain a records array", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristIdentityProvidersTableId: "identity-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ message: "unexpected payload" }),
      });

      await expect(
        service.publishIdentityProviders([
          identityProviderFactory.createIdentityProviderFromDb({}),
        ]),
      ).rejects.toEqual(
        new Error(
          `Unexpected Grist records response shape for table identity-providers-table: {"message":"unexpected payload"}`,
        ),
      );
    });

    it("should return false when Grist records fetch fails", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristIdentityProvidersTableId: "identity-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        statusText: "Unauthorized",
        text: jest.fn().mockResolvedValue("invalid api key"),
      });

      await expect(
        service.publishIdentityProviders([
          identityProviderFactory.createIdentityProviderFromDb({}),
        ]),
      ).rejects.toEqual(
        new Error(
          "Could not fetch Grist records: Unauthorized (invalid api key)",
        ),
      );
    });

    it("should add a new identity provider when it does not exist in Grist", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristIdentityProvidersTableId: "identity-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ records: [] }),
      });

      const identityProviders = [
        {
          uid: "new-idp",
          title: "New Identity Provider",
          active: true,
          discoveryUrl: "https://example.com/.well-known",
          attachedEmailDomains: ["example.com"],
          siret: "12345678901234",
          id_token_signed_response_alg: "RS256" as const,
          userinfo_signed_response_alg: "RS256" as const,
        },
      ].map(identityProviderFactory.createIdentityProviderFromDb);

      await service.publishIdentityProviders(identityProviders);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const upsertCall = (global.fetch as jest.Mock).mock.calls[1];
      const upsertBody = JSON.parse(upsertCall[1].body);
      expect(upsertBody.records).toHaveLength(1);
      expect(upsertBody.records[0].fields.UID).toBe("new-idp");
    });

    it("should bound every Grist request with a timeout", async () => {
      (configService.get as jest.Mock).mockReturnValue({
        ...baseMockGristConfig,
        gristIdentityProvidersTableId: "identity-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      });
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          records: [
            {
              id: 1,
              fields: {
                UID: "deleted-idp",
                Reseau: "test-network",
                Environnement: "test-env",
              },
            },
          ],
        }),
      });

      await service.publishIdentityProviders(
        [{ uid: "new-idp" }].map(
          identityProviderFactory.createIdentityProviderFromDb,
        ),
      );

      // Read, delete and upsert.
      expect(global.fetch).toHaveBeenCalledTimes(3);
      for (const [, options] of (global.fetch as jest.Mock).mock.calls) {
        expect(options.signal).toBeInstanceOf(AbortSignal);
      }
    });

    it("should delete an identity provider when it no longer exists locally", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristIdentityProvidersTableId: "identity-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          records: [
            {
              id: 123,
              fields: {
                UID: "old-idp",
                Reseau: "test-network",
                Environnement: "test-env",
                Titre: "Old Provider",
              },
            },
          ],
        }),
      });

      await service.publishIdentityProviders([
        identityProviderFactory.createIdentityProviderFromDb({
          uid: "new-idp",
        }),
      ]);

      // Reading, deleting the old record, adding the new one
      expect(global.fetch).toHaveBeenCalledTimes(3);
      const deleteCall = (global.fetch as jest.Mock).mock.calls[1];
      expect(deleteCall[0]).toContain("/records/delete");
      const deleteBody = JSON.parse(deleteCall[1].body);
      expect(deleteBody).toEqual([123]);
    });

    it("should update an identity provider when fields have changed", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristIdentityProvidersTableId: "identity-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          records: [
            {
              id: 456,
              fields: {
                UID: "existing-idp",
                Reseau: "test-network",
                Environnement: "test-env",
                Titre: "Old Title",
                Actif: "Oui",
              },
            },
          ],
        }),
      });

      const identityProviders = [
        {
          uid: "existing-idp",
          title: "Updated Title",
          active: true,
          discoveryUrl: "https://example.com/.well-known",
          attachedEmailDomains: ["example.com"],
          siret: "12345678901234",
          id_token_signed_response_alg: "RS256" as const,
          userinfo_signed_response_alg: "RS256" as const,
        },
      ].map(identityProviderFactory.createIdentityProviderFromDb);

      await service.publishIdentityProviders(identityProviders);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const upsertCall = (global.fetch as jest.Mock).mock.calls[1];
      const upsertBody = JSON.parse(upsertCall[1].body);
      expect(upsertBody.records).toHaveLength(1);
      expect(upsertBody.records[0].fields.Titre).toBe("Updated Title");
    });
  });

  describe("publishServiceProviders", () => {
    it("should skip publication when Grist domain is not configured", async () => {
      (configService.get as jest.Mock).mockReturnValue({});

      await expect(service.publishServiceProviders([])).resolves.toEqual({
        ok: true,
      });
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should add a new service provider when it does not exist in Grist", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristServiceProvidersTableId: "service-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ records: [] }),
      });

      const serviceProviders = [
        {
          key: "new-sp",
          name: "New Service Provider",
          active: true,
          redirect_uris: ["https://example.com"],
        },
      ].map(serviceProviderFactory.createServiceProviderFromDb);

      await service.publishServiceProviders(serviceProviders);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const upsertCall = (global.fetch as jest.Mock).mock.calls[1];
      const upsertBody = JSON.parse(upsertCall[1].body);
      expect(upsertBody.records).toHaveLength(1);
      expect(upsertBody.records[0].fields.UID).toBe("new-sp");
    });

    it("should delete a service provider when it no longer exists locally", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristServiceProvidersTableId: "service-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          records: [
            {
              id: 123,
              fields: {
                UID: "old-sp",
                Reseau: "test-network",
                Environnement: "test-env",
                Nom: "Old Provider",
              },
            },
          ],
        }),
      });

      await service.publishServiceProviders([
        serviceProviderFactory.createServiceProviderFromDb({ key: "new-sp" }),
      ]);

      // Reading, deleting the old record, adding the new one
      expect(global.fetch).toHaveBeenCalledTimes(3);
      const deleteCall = (global.fetch as jest.Mock).mock.calls[1];
      expect(deleteCall[0]).toContain("/records/delete");
      const deleteBody = JSON.parse(deleteCall[1].body);
      expect(deleteBody).toEqual([123]);
    });

    it("should update a service provider when fields have changed", async () => {
      const mockGristConfig = {
        ...baseMockGristConfig,
        gristServiceProvidersTableId: "service-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      };
      (configService.get as jest.Mock).mockReturnValue(mockGristConfig);

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          records: [
            {
              id: 456,
              fields: {
                UID: "existing-sp",
                Reseau: "test-network",
                Environnement: "test-env",
                Nom: "Old Title",
                Actif: "Oui",
                Liste_des_URL_de_callback: "https://example.com",
              },
            },
          ],
        }),
      });

      const serviceProviders = [
        {
          key: "existing-sp",
          name: "Updated Title",
          active: true,
          redirect_uris: ["https://example.com"],
        },
      ].map(serviceProviderFactory.createServiceProviderFromDb);

      await service.publishServiceProviders(serviceProviders);

      expect(global.fetch).toHaveBeenCalledTimes(2);
      const upsertCall = (global.fetch as jest.Mock).mock.calls[1];
      const upsertBody = JSON.parse(upsertCall[1].body);
      expect(upsertBody.records).toHaveLength(1);
      expect(upsertBody.records[0].fields.Nom).toBe("Updated Title");
    });
  });

  describe("publication guards", () => {
    const apiGristConfig = {
      ...baseMockGristConfig,
      gristIdentityProvidersTableId: "identity-providers-table",
      gristServiceProvidersTableId: "service-providers-table",
      gristNetworkName: "test-network",
      gristEnvironmentName: "test-env",
    };

    beforeEach(() => {
      (configService.get as jest.Mock).mockReturnValue(apiGristConfig);
    });

    it("should refuse to publish no identity provider, which would delete all the rows of the network", async () => {
      await expect(service.publishIdentityProviders([])).rejects.toThrow(
        "No identity providers to publish: Grist keeps the identity providers of the network and is no longer up to date",
      );
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should refuse to publish no service provider", async () => {
      await expect(service.publishServiceProviders([])).rejects.toThrow(
        "No service providers to publish: Grist keeps the service providers of the network and is no longer up to date",
      );
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should refuse to publish malformed identity providers, listing them all", async () => {
      const identityProviders = [
        { uid: "idp-ok" },
        { uid: "", attachedEmailDomains: undefined },
        { uid: "idp-no-title", title: undefined },
      ].map(identityProviderFactory.createIdentityProviderFromDb);
      identityProviders.forEach((identityProvider, index) => {
        identityProvider._id = `id-${index}` as any;
      });

      await expect(
        service.publishIdentityProviders(identityProviders),
      ).rejects.toThrow(
        "Refusing to publish the identity providers, Grist is no longer up to date. Malformed documents (2):\n" +
          "id-1: uid is not a non-empty string, attachedEmailDomains is not a list of strings\n" +
          "id-2: title is not a string",
      );
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should refuse to publish malformed service providers", async () => {
      const serviceProvider =
        serviceProviderFactory.createServiceProviderFromDb({ key: "sp-a" });
      serviceProvider._id = "id-0" as any;
      delete serviceProvider.scopes;

      await expect(
        service.publishServiceProviders([serviceProvider]),
      ).rejects.toThrow("id-0: scopes is not a list of strings");
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe("default SIRET", () => {
    beforeEach(() => {
      (configService.get as jest.Mock).mockReturnValue({
        ...baseMockGristConfig,
        gristIdentityProvidersTableId: "identity-providers-table",
        gristNetworkName: "test-network",
        gristEnvironmentName: "test-env",
      });
    });

    it("should publish an empty default SIRET when the identity provider has none", async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ records: [] }),
      });

      await service.publishIdentityProviders([
        identityProviderFactory.createIdentityProviderFromDb({
          siret: undefined,
        }),
      ]);

      const upsertBody = JSON.parse(
        (global.fetch as jest.Mock).mock.calls[1][1].body,
      );
      expect(upsertBody.records[0].fields.SIRET_par_defaut).toBe("");
    });
  });

  describe("computeRecordUpdates", () => {
    it("should return empty arrays when nothing has changed", () => {
      const previousRecords = [
        {
          id: 1,
          fields: {
            UID: "uid-1",
            Reseau: "test-network",
            Environnement: "test-env",
            Titre: "Provider 1",
          },
        },
      ];
      const nextRecords = [
        {
          UID: "uid-1",
          Reseau: "test-network",
          Environnement: "test-env",
          Titre: "Provider 1",
        },
      ];

      const result = service["computeRecordUpdates"](
        previousRecords,
        nextRecords,
      );

      expect(result.recordIdsToDelete).toEqual([]);
      expect(result.recordsToUpsert).toEqual([]);
    });

    it("should add new provider when it does not exist in previous records", () => {
      const previousRecords = [
        {
          id: 1,
          fields: {
            UID: "uid-1",
            Reseau: "test-network",
            Environnement: "test-env",
            Titre: "Provider 1",
          },
        },
      ];
      const nextRecords = [
        {
          UID: "uid-1",
          Reseau: "test-network",
          Environnement: "test-env",
          Titre: "Provider 1",
        },
        {
          UID: "uid-2",
          Reseau: "test-network",
          Environnement: "test-env",
          Titre: "Provider 2",
        },
      ];

      const result = service["computeRecordUpdates"](
        previousRecords,
        nextRecords,
      );

      expect(result.recordIdsToDelete).toEqual([]);
      expect(result.recordsToUpsert).toEqual([nextRecords[1]]);
    });

    it("should update provider when fields have changed", () => {
      const previousRecords = [
        {
          id: 1,
          fields: {
            UID: "uid-1",
            Reseau: "test-network",
            Environnement: "test-env",
            Titre: "Provider 1",
          },
        },
      ];
      const nextRecords = [
        {
          UID: "uid-1",
          Reseau: "test-network",
          Environnement: "test-env",
          Titre: "Provider 1 Updated",
        },
      ];

      const result = service["computeRecordUpdates"](
        previousRecords,
        nextRecords,
      );

      expect(result.recordIdsToDelete).toEqual([]);
      expect(result.recordsToUpsert).toEqual([nextRecords[0]]);
    });

    it("should delete provider when it no longer exists in next records", () => {
      const previousRecords = [
        {
          id: 1,
          fields: {
            UID: "uid-1",
            Reseau: "test-network",
            Environnement: "test-env",
            Titre: "Provider 1",
          },
        },
        {
          id: 2,
          fields: {
            UID: "uid-2",
            Reseau: "test-network",
            Environnement: "test-env",
            Titre: "Provider 2",
          },
        },
      ];
      const nextRecords = [
        {
          UID: "uid-1",
          Reseau: "test-network",
          Environnement: "test-env",
          Titre: "Provider 1",
        },
      ];

      const result = service["computeRecordUpdates"](
        previousRecords,
        nextRecords,
      );

      expect(result.recordIdsToDelete).toEqual([2]);
      expect(result.recordsToUpsert).toEqual([]);
    });
  });

  describe("upsertGristRecords", () => {
    it("should not slice records when count is below threshold (100)", async () => {
      const records = Array.from({ length: 50 }, (_, i) => ({
        UID: `uid-${i}`,
        Reseau: "test-network",
        Environnement: "test-env",
      }));

      await service["upsertGristRecords"](records, "test-table-id");

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("should slice records when count exceeds threshold (100)", async () => {
      const records = Array.from({ length: 250 }, (_, i) => ({
        UID: `uid-${i}`,
        Reseau: "test-network",
        Environnement: "test-env",
      }));

      await service["upsertGristRecords"](records, "test-table-id");

      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it("should slice records into correct chunk sizes", async () => {
      const records = Array.from({ length: 250 }, (_, i) => ({
        UID: `uid-${i}`,
        Reseau: "test-network",
        Environnement: "test-env",
      }));

      await service["upsertGristRecords"](records, "test-table-id");

      const calls = (global.fetch as jest.Mock).mock.calls;
      const firstCallBody = JSON.parse(calls[0][1].body);
      const secondCallBody = JSON.parse(calls[1][1].body);
      const thirdCallBody = JSON.parse(calls[2][1].body);

      expect(firstCallBody.records).toHaveLength(100);
      expect(secondCallBody.records).toHaveLength(100);
      expect(thirdCallBody.records).toHaveLength(50);
    });
  });
});
