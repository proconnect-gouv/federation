import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { getLoggerMock } from "#mocks/logger";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { v4 as uuid, Version4Options } from "uuid";
import { AccountFcaService } from "./account-fca.service";

jest.mock("uuid");
type uuidType = (
  options?: Version4Options,
  buf?: undefined,
  offset?: number,
) => string;

describe("AccountFcaService", () => {
  let service: AccountFcaService;
  let configService: any;
  let loggerMock: ReturnType<typeof getLoggerMock>;

  let modelMock: any;

  beforeEach(async () => {
    configService = {
      get: jest.fn().mockReturnValue({ defaultIdpId: "default-idp" }),
    };

    modelMock = jest.fn().mockImplementation((data) => ({
      ...data,
      idpIdentityKeys: [],
    }));
    modelMock.findOne = jest.fn();
    modelMock.findOneAndUpdate = jest.fn();
    modelMock.exists = jest.fn();

    loggerMock = getLoggerMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConfigService,
        AccountFcaService,
        {
          provide: getModelToken("AccountFca"),
          useValue: modelMock,
        },
        {
          provide: LoggerService,
          useValue: loggerMock,
        },
      ],
    })
      .overrideProvider(ConfigService)
      .useValue(configService)
      .compile();

    service = module.get<AccountFcaService>(AccountFcaService);
  });

  describe("getOrCreateAccount", () => {
    it("should NOT reconcile a PCI account with another PCI account", async () => {
      modelMock.findOne.mockReturnValueOnce(null);

      const result = await service.getOrCreateAccount(
        "default-idp",
        "sub",
        "email@domain",
      );

      // Looking for an existing account by sub and uid fails, but…
      expect(modelMock.findOne.mock.calls[0][0]).toMatchObject({
        idpIdentityKeys: {
          $elemMatch: {
            idpSub: "sub",
            idpUid: "default-idp",
          },
        },
      });

      // …no reconciliation because the target is a PCI account
      expect(modelMock.findOne.mock.calls).toHaveLength(1);
      expect(result.sub).not.toBe("sub");
    });

    it("should create a new PCI account if none is found", async () => {
      const mockUuid = "new-unique-id";
      jest.mocked<uuidType>(uuid).mockReturnValue(mockUuid);

      modelMock.findOne.mockResolvedValue(null);
      modelMock.findOneAndUpdate.mockResolvedValue({});

      const result = await service.getOrCreateAccount(
        "default-idp",
        "sub",
        "email@domain",
      );

      expect(result.sub).toBe(mockUuid);
      expect(result.idpIdentityKeys).toContainEqual({
        idpUid: "default-idp",
        idpSub: "sub",
        idpMail: "email@domain",
      });
    });
  });
  describe("checkEmailExists", () => {
    it("should return false when an account with the email exists", async () => {
      modelMock.exists.mockResolvedValue({ _id: "1" });

      const result = await service.checkEmailExists("email@domain");

      expect(modelMock.exists).toHaveBeenCalledWith({
        idpIdentityKeys: { $elemMatch: { idpMail: "email@domain" } },
      });
      expect(result).toBe(true);
    });

    it("should return true when no account with the email exists", async () => {
      modelMock.exists.mockResolvedValue(null);

      const result = await service.checkEmailExists("missing@domain");

      expect(modelMock.exists).toHaveBeenCalledWith({
        idpIdentityKeys: { $elemMatch: { idpMail: "missing@domain" } },
      });
      expect(result).toBe(false);
    });
  });
});
