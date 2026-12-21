import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "nestjs-config";
import { identityProviderFactory } from "../identity-provider/fixtures";
import { LoggerService } from "../logger/logger.service";
import { serviceProviderFactory } from "../service-provider/fixtures";
import { GristPublisherService } from "./grist-publisher.service";
import { GristS3UploaderService } from "./grist-s3-uploader.service";

describe("GristPublisherService", () => {
  let service: GristPublisherService;
  let configService: ConfigService;
  let loggerService: LoggerService;
  const s3UploaderMock = { upload: jest.fn() };

  const baseMockGristConfig = {
    gristPublicationTarget: "api",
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
        { provide: GristS3UploaderService, useValue: s3UploaderMock },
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
      (configService.get as jest.Mock).mockReturnValue({
        gristPublicationTarget: "api",
      });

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

      await expect(service.publishIdentityProviders([])).rejects.toEqual(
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

      expect(service.publishIdentityProviders([])).rejects.toEqual(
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

      await service.publishIdentityProviders([]);

      expect(global.fetch).toHaveBeenCalledTimes(2);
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
      (configService.get as jest.Mock).mockReturnValue({
        gristPublicationTarget: "api",
      });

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

      await service.publishServiceProviders([]);

      expect(global.fetch).toHaveBeenCalledTimes(2);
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

  describe("S3 publication", () => {
    const s3GristConfig = {
      gristPublicationTarget: "s3",
      gristNetworkName: "rie",
      gristEnvironmentName: "production",
      s3: {
        endpoint: "https://s3.example.com",
        region: "fr",
        bucketName: "private-bucket",
        accessKeyId: "access-key-id",
        secretAccessKey: "secret-access-key",
      },
    };

    beforeEach(() => {
      (configService.get as jest.Mock).mockReturnValue(s3GristConfig);
    });

    it("should write all the identity providers as one CSV file, without calling Grist", async () => {
      const identityProviders = [
        {
          uid: "idp-b",
          title: 'Fournisseur "B", le second',
          attachedEmailDomains: ["b.fr", "b.gouv.fr"],
        },
        { uid: "idp-a", title: "Fournisseur A", active: false },
      ].map(identityProviderFactory.createIdentityProviderFromDb);

      await expect(
        service.publishIdentityProviders(identityProviders),
      ).resolves.toEqual({ ok: true });

      expect(global.fetch).not.toHaveBeenCalled();
      expect(s3UploaderMock.upload).toHaveBeenCalledTimes(1);
      const [name, csv] = s3UploaderMock.upload.mock.calls[0];
      expect(name).toBe("fournisseurs-d-identite_rie_production.csv");
      expect(csv.split("\r\n")).toEqual([
        "Reseau,Environnement,UID,Titre,Actif,URL_de_decouverte,Liste_des_FQDN,SIRET_par_defaut,Alg_ID_token,Alg_userinfo,Routage_active,Adresse_e_mail_de_support,Utilisation_de_l_hyyyperbridge,Entra_ID,MFA_compliant,MFA_compliance_note",
        "rie,production,idp-a,Fournisseur A,Non,https://default.discovery-url.fr,,,ES256,ES256,Oui,support@email.fr,Non,Non,Non,",
        'rie,production,idp-b,"Fournisseur ""B"", le second",Oui,https://default.discovery-url.fr,"b.fr\nb.gouv.fr",,ES256,ES256,Oui,support@email.fr,Non,Non,Non,',
        "",
      ]);
    });

    it("should write all the service providers as one CSV file, without calling Grist", async () => {
      const serviceProviders = [
        { key: "sp-a", name: "Service A", scopes: ["openid", "email"] },
      ].map(serviceProviderFactory.createServiceProviderFromDb);

      await service.publishServiceProviders(serviceProviders);

      expect(global.fetch).not.toHaveBeenCalled();
      const [name, csv] = s3UploaderMock.upload.mock.calls[0];
      expect(name).toBe("fournisseurs-de-service_rie_production.csv");
      const [header, line] = csv.split("\r\n");
      expect(header).toBe(
        "Reseau,Environnement,UID,Nom,Actif,Accepte_le_prive,Liste_des_URL_de_callback,Liste_des_URL_de_logout,Alg_ID_token,Alg_userinfo,Scopes",
      );
      expect(line).toMatch(
        /^rie,production,sp-a,Service A,.*,"openid, email"$/,
      );
    });

    it("should fail the publication, without writing, when a variable of the S3 bucket is missing", async () => {
      (configService.get as jest.Mock).mockReturnValue({
        ...s3GristConfig,
        s3: { ...s3GristConfig.s3, bucketName: undefined },
      });

      await expect(service.publishIdentityProviders([])).rejects.toThrow(
        'GRIST_PUBLICATION_TARGET is "s3" but these variables are missing: PRIVATE_S3_BUCKET_NAME',
      );
      expect(s3UploaderMock.upload).not.toHaveBeenCalled();
    });

    it("should fail the publication when the publication target is not set", async () => {
      (configService.get as jest.Mock).mockReturnValue({});

      await expect(service.publishServiceProviders([])).rejects.toThrow(
        'GRIST_PUBLICATION_TARGET must be set to "api" or "s3"',
      );
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should fail the publication with an unknown publication target", async () => {
      (configService.get as jest.Mock).mockReturnValue({
        gristPublicationTarget: "ftp",
      });

      await expect(service.publishServiceProviders([])).rejects.toThrow(
        'GRIST_PUBLICATION_TARGET must be "api" or "s3", not "ftp"',
      );
      expect(global.fetch).not.toHaveBeenCalled();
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
