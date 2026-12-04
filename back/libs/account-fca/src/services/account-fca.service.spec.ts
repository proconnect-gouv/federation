import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { getLoggerMock } from "#mocks/logger";
import { getModelToken } from "@nestjs/mongoose";
import { Test, TestingModule } from "@nestjs/testing";
import { AccountFcaService } from "./account-fca.service";

jest.mock("uuid");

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

    it("should push a new idpIdentityKey if not already present", async () => {
      const existingAccount = {
        sub: "12345",
        active: true,
        idpIdentityKeys: [
          {
            idpUid: "existing-uid",
            idpSub: "existing-sub",
            idpMail: "email@other",
          },
        ],
      };

      modelMock.findOne.mockResolvedValue(existingAccount);
      modelMock.findOneAndUpdate.mockResolvedValue({});

      const result = await service.getOrCreateAccount(
        "new-uid",
        "new-sub",
        "email@domain",
      );

      expect(result.idpIdentityKeys).toEqual([
        {
          idpUid: "existing-uid",
          idpSub: "existing-sub",
          idpMail: "email@other",
        },
        {
          idpUid: "new-uid",
          idpSub: "new-sub",
          idpMail: "email@domain",
        },
      ]);
    });

    it("should update an idpIdentityKey with (uid,sub) with a different email", async () => {
      const existingAccount = {
        sub: "12345",
        active: true,
        idpIdentityKeys: [
          {
            idpUid: "existing-uid",
            idpSub: "existing-sub",
            idpMail: "email@other",
          },
        ],
      };

      modelMock.findOne.mockResolvedValue(existingAccount);
      modelMock.findOneAndUpdate.mockResolvedValue({});

      const result = await service.getOrCreateAccount(
        "existing-uid",
        "existing-sub",
        "email@domain",
      );

      expect(result.idpIdentityKeys).toEqual([
        {
          idpUid: "existing-uid",
          idpSub: "existing-sub",
          idpMail: "email@domain",
        },
      ]);
    });

    it("should warn when an existing (uid,sub) comes with a different email", async () => {
      modelMock.findOne.mockResolvedValue({
        sub: "12345",
        active: true,
        idpIdentityKeys: [
          {
            idpUid: "existing-uid",
            idpSub: "existing-sub",
            idpMail: "email@other",
          },
        ],
      });

      await service.getOrCreateAccount(
        "existing-uid",
        "existing-sub",
        "email@domain",
      );

      expect(loggerMock.warn).toHaveBeenCalledExactlyOnceWith({
        code: "idp_sub_shared_by_different_emails",
        accountSub: "12345",
        storedIdpMails: ["email@other"],
      });
    });

    it("should warn when any key with the same (uid,sub) has a different email, not only the first one", async () => {
      modelMock.findOne.mockResolvedValue({
        sub: "12345",
        active: true,
        idpIdentityKeys: [
          {
            idpUid: "existing-uid",
            idpSub: "existing-sub",
            idpMail: "email@domain",
          },
          {
            idpUid: "existing-uid",
            idpSub: "existing-sub",
            idpMail: "email@other",
          },
        ],
      });

      await service.getOrCreateAccount(
        "existing-uid",
        "existing-sub",
        "email@domain",
      );

      expect(loggerMock.warn).toHaveBeenCalledExactlyOnceWith({
        code: "idp_sub_shared_by_different_emails",
        accountSub: "12345",
        storedIdpMails: ["email@domain", "email@other"],
      });
    });

    it("should not throw nor warn when the existing key has no email", async () => {
      modelMock.findOne.mockResolvedValue({
        sub: "12345",
        active: true,
        idpIdentityKeys: [{ idpUid: "existing-uid", idpSub: "existing-sub" }],
      });

      await service.getOrCreateAccount(
        "existing-uid",
        "existing-sub",
        "email@domain",
      );

      expect(loggerMock.warn).not.toHaveBeenCalled();
    });

    it("should not warn when an existing (uid,sub) comes with the same email in a different case", async () => {
      modelMock.findOne.mockResolvedValue({
        sub: "12345",
        active: true,
        idpIdentityKeys: [
          {
            idpUid: "existing-uid",
            idpSub: "existing-sub",
            idpMail: "email@domain",
          },
        ],
      });

      await service.getOrCreateAccount(
        "existing-uid",
        "existing-sub",
        "Email@Domain",
      );

      expect(loggerMock.warn).not.toHaveBeenCalled();
    });

    it("should not warn when the account is found by email reconciliation", async () => {
      modelMock.findOne.mockReturnValueOnce(null);
      modelMock.findOne.mockReturnValueOnce({
        active: true,
        sub: "pci-sub",
        idpIdentityKeys: [
          {
            idpUid: "default-idp",
            idpSub: "pci-idp-sub",
            idpMail: "email@domain",
          },
        ],
      });

      await service.getOrCreateAccount("uid", "sub", "email@domain");

      expect(loggerMock.warn).not.toHaveBeenCalled();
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
  });
});
