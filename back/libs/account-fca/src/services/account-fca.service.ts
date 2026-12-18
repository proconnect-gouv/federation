import { ConfigService } from "#libs/config";
import { LoggerService } from "#libs/logger";
import { AppConfig } from "#src/dto/index";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { filter, isEmpty, isEqual } from "lodash";
import { Model } from "mongoose";
import { v4 as uuid } from "uuid";
import { AccountFca } from "../schemas";

@Injectable()
export class AccountFcaService {
  constructor(
    private readonly config: ConfigService,
    private readonly logger: LoggerService,
    @InjectModel("AccountFca") private model: Model<AccountFca>,
  ) {}

  async getAccountBySub(sub: string) {
    return await this.model.findOne<AccountFca>({ sub });
  }

  async getAccountByIdpAgentKeys(idpSub: string, idpUid: string) {
    return await this.model.findOne<AccountFca>({
      idpIdentityKeys: {
        $elemMatch: {
          idpSub,
          idpUid,
        },
      },
    });
  }

  private async getReconciledAccount(idpUid: string, idpMail: string) {
    const defaultIdpId = this.config.get<AppConfig>("App").defaultIdpId;
    if (idpUid !== defaultIdpId) {
      return await this.model.findOne<AccountFca>({
        idpIdentityKeys: {
          $elemMatch: {
            // We lowercase the email because the email case might change across different identity providers
            // Note that this works because all emails from PCI (e.g. the default idp) are lowercase.
            // This approach is limited to matching identities from the default identity provider only.
            idpMail: idpMail.toLowerCase(),
            idpUid: defaultIdpId,
          },
        },
      });
    }
    return null;
  }

  createAccount(): AccountFca {
    const sub: string = uuid();
    return new this.model({ sub });
  }

  async upsertWithSub(account: AccountFca): Promise<void> {
    await this.model.findOneAndUpdate(
      {
        sub: account.sub,
      },
      account,
      { upsert: true },
    );
  }

  async getOrCreateAccount(
    loginIdpUid: string,
    idpSub: string,
    idpMail: string,
  ) {
    // A copy of the default IdP shares its issuer and its subs: storing its
    // logins under the default IdP's uid keeps the user's sub, and lets the
    // reconciliation by email find it when the user moves to another IdP.
    const { defaultIdpId, defaultIdpAliasIds } =
      this.config.get<AppConfig>("App");
    const idpUid = defaultIdpAliasIds.includes(loginIdpUid)
      ? defaultIdpId
      : loginIdpUid;
    const idpAgentKeys = { idpUid, idpSub };
    const idpFullKeys = { idpUid, idpSub, idpMail };

    let account = await this.getAccountByIdpAgentKeys(idpSub, idpUid);
    if (account) {
      this.warnIfIdpSubIsSharedByDifferentEmails(
        account,
        idpUid,
        idpSub,
        idpMail,
      );
    }
    account = account || (await this.getReconciledAccount(idpUid, idpMail));
    account = account || this.createAccount();

    account.idpIdentityKeys = filter(
      account.idpIdentityKeys,
      ({ idpSub, idpUid }) => !isEqual({ idpSub, idpUid }, idpAgentKeys),
    );
    account.idpIdentityKeys.push(idpFullKeys);

    account.lastConnection = new Date();

    await this.upsertWithSub(account);

    return account;
  }

  private warnIfIdpSubIsSharedByDifferentEmails(
    account: AccountFca,
    idpUid: string,
    idpSub: string,
    idpMail: string,
  ) {
    const storedIdpEmail = account.idpIdentityKeys.find(
      (key) => key.idpUid === idpUid && key.idpSub === idpSub,
    )?.idpMail;

    if (
      storedIdpEmail &&
      storedIdpEmail.toLowerCase() !== idpMail.toLowerCase()
    ) {
      this.logger.warn({
        code: "idp_sub_shared_by_different_emails",
        accountSub: account.sub,
        storedIdpEmail,
      });
    }
  }

  async checkEmailExists(idpMail: string) {
    const account = await this.model.exists({
      idpIdentityKeys: { $elemMatch: { idpMail } },
    });
    return !isEmpty(account);
  }
}
