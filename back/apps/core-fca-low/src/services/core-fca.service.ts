import { ConfigService } from "#libs/config";
import { IdentityProviderAdapterMongoService } from "#libs/identity-provider-adapter-mongo";
import { LoggerService } from "#libs/logger";
import { IdentityProviderMetadata } from "#libs/oidc";
import { AppConfig } from "#src/dto/index";
import { Injectable } from "@nestjs/common";
import ipaddr from "ipaddr.js";
import { isEmpty } from "lodash";
import {
  InvalidEmailDomainException,
  UnauthorizedEmailException,
} from "../exceptions";

@Injectable()
export class CoreFcaService {
  constructor(
    private readonly config: ConfigService,
    private readonly identityProvider: IdentityProviderAdapterMongoService,
    private readonly logger: LoggerService,
  ) {}

  hasDefaultIdp(providersUid: string[]): boolean {
    const defaultIdpId = this.config.get<AppConfig>("App").defaultIdpId;
    return providersUid.includes(defaultIdpId);
  }

  async computeIsIdpOnlyAccessibleThroughRIE(idpId: string): Promise<boolean> {
    const idp = await this.identityProvider.getById(idpId);
    return idp.useTheHyyyperbridge;
  }

  isIpOnRie(browserIp: string | undefined): boolean {
    if (!browserIp) {
      return false;
    }
    const { rieIpRanges } = this.config.get<AppConfig>("App");

    const address = ipaddr.parse(browserIp);

    return rieIpRanges.some((rieIpRange) => {
      return address.match(ipaddr.parseCIDR(rieIpRange));
    });
  }

  getSortedDisplayableIdentityProviders(
    identityProviders: IdentityProviderMetadata[],
  ): IdentityProviderMetadata[] {
    const defaultIdpId = this.config.get<AppConfig>("App").defaultIdpId;

    const filteredIdentityProviders = identityProviders.map(
      (identityProvider) => ({
        ...identityProvider,
        title:
          identityProvider.uid === defaultIdpId
            ? "Autre (via ProConnect Identité)"
            : identityProvider.title,
      }),
    );

    // sort providers by title alphabetically with the default IdP at the end of the list
    return filteredIdentityProviders.sort((a, b) => {
      if (a.uid === defaultIdpId) return 1;
      if (b.uid === defaultIdpId) return -1;
      return a.title.localeCompare(b.title, "fr");
    });
  }

  async selectIdpsFromEmail(
    email: string,
  ): Promise<IdentityProviderMetadata[]> {
    const idpsAttachedToEmailDomain =
      await this.identityProvider.getIdpsByEmail(email);

    // we get the part before the last @ to check if it's a "passe-droit" email
    const emailPrefix = email.substring(0, email.lastIndexOf("@"));

    const { idpRoutingForcingEmailSuffix } = this.config.get<AppConfig>("App");
    const idpsWithRoutingEnabled = idpsAttachedToEmailDomain.filter(
      (idp) =>
        idp.isRoutingEnabled ||
        emailPrefix.endsWith(idpRoutingForcingEmailSuffix),
    );

    // when there is no idp mapped for this attached email domain
    // we check if there is or not a default idp set in the app
    // if yes, we return the default idp
    // if no, we return an empty config and we deduce that the default idp is not accepted
    if (isEmpty(idpsWithRoutingEnabled)) {
      const { defaultIdpId } = this.config.get<AppConfig>("App");

      if (!defaultIdpId) {
        return [];
      }

      return [await this.identityProvider.getById(defaultIdpId)];
    }

    return idpsWithRoutingEnabled;
  }

  // check if the idp is allowed to authenticate the user with this email
  async ensureIdpCanServeThisEmail(
    idpId: string,
    email: string,
  ): Promise<boolean> {
    const identityProvider = await this.identityProvider.getById(idpId);

    const emailDomain = this.identityProvider.getDomainFromEmail(email);

    if (identityProvider.attachedEmailDomains?.includes(emailDomain)) {
      return;
    }

    if (identityProvider.extraAcceptedEmailDomains?.includes(emailDomain)) {
      this.logger.warn({ code: "extra_accepted_email_domain" });

      return;
    }

    // only the default idp is allowed to serve unlisted email domains
    const { defaultIdpId, acceptUnlistedEmailDomains } =
      this.config.get<AppConfig>("App");
    if (defaultIdpId === idpId) {
      return;
    }

    // the sandbox environment still lets every idp serve any email domain
    if (acceptUnlistedEmailDomains) {
      this.logger.warn({ code: "unlisted_email_domain_accepted_by_flag" });

      return;
    }

    const contact =
      identityProvider.supportEmail ||
      this.config.get<AppConfig>("App").supportEmail;

    throw new InvalidEmailDomainException(
      identityProvider.name,
      email,
      contact,
    );
  }

  /**
   * Only policemen can connect to Uniforces.
   */
  ensureEmailIsAuthorizedForSp(spId: string, email: string): void {
    const emailDomain = this.identityProvider.getDomainFromEmail(email);
    const { spAuthorizedAttachedEmailDomainsConfigs } =
      this.config.get<AppConfig>("App");

    const authorizedAttachedEmailDomainsConfig =
      spAuthorizedAttachedEmailDomainsConfigs.find((config) => {
        return config.spId === spId;
      });

    if (isEmpty(authorizedAttachedEmailDomainsConfig)) return;

    if (
      authorizedAttachedEmailDomainsConfig.authorizedAttachedEmailDomains.some(
        (emailDomainInConfig) => emailDomainInConfig === emailDomain,
      )
    ) {
      return;
    }

    throw new UnauthorizedEmailException(
      authorizedAttachedEmailDomainsConfig.spName,
      authorizedAttachedEmailDomainsConfig.spContact,
      authorizedAttachedEmailDomainsConfig.authorizedAttachedEmailDomains,
    );
  }
}
