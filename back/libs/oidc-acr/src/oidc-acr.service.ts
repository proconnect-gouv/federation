import { get, intersection, isArray, isEmpty, isString } from "lodash";

import { Injectable } from "@nestjs/common";

import { ConfigService } from "#libs/config";
import { OidcProviderConfig } from "#libs/oidc-provider";
import { AppConfig, UserSession } from "#src";

import { LoggerService } from "#libs/logger";
import { AcrClaims, AcrValues, ExtendedInteraction } from "./oidc-acr.type";

@Injectable()
export class OidcAcrService {
  acrEmailVerificationMapping = {
    eidas1: "eidas1-mfa",
    eidas0: "eidas0-mfa",
  };
  // A cross-device authenticated requester did not authenticate on its own
  // device: the reviewer's ACR is capped for the requester
  crossDeviceAuthenticationMaxAcr = "eidas1-mfa";
  acrValuesAboveXdaMaxAcr = ["eidas2", "eidas3"];
  constructor(
    private readonly config: ConfigService,
    private readonly logger: LoggerService,
  ) {}

  /**
   *  @returns the ACR for the current session, or undefined if the essential ACR requirement is not satisfied
   */
  getInteractionAcr({
    idpAcr,
    spEssentialAcr,
    isEmailVerifiedByPcf,
    idpAmr,
    isCrossDeviceAuthenticated,
  }: Pick<
    UserSession,
    | "idpAcr"
    | "spEssentialAcr"
    | "isEmailVerifiedByPcf"
    | "idpAmr"
    | "isCrossDeviceAuthenticated"
  >): string | undefined {
    const spEssentialAcrValues = spEssentialAcr?.split(" ") || [];
    const { supportedAcrValues } =
      this.config.get<OidcProviderConfig>("OidcProvider");
    let supportedIdpAcr = idpAcr;

    if (!Array.from(supportedAcrValues).includes(idpAcr)) {
      // If the IdP's ACR value is not supported, fallback to 'eidas1'
      // Note: Some IdPs, especially from Fonction Publique Territoriale, may use lower ACRs
      supportedIdpAcr = "eidas1";
    }

    if (
      isCrossDeviceAuthenticated &&
      this.acrValuesAboveXdaMaxAcr.includes(supportedIdpAcr)
    ) {
      supportedIdpAcr = this.crossDeviceAuthenticationMaxAcr;
    }

    if (
      isEmpty(spEssentialAcr) ||
      spEssentialAcrValues.includes(supportedIdpAcr)
    ) {
      return supportedIdpAcr;
    }

    // TEMPORARY: the "mail" amr check is disabled while a copy of the default
    // IdP, not MFA compliant, serves a partner's email domain: ProConnect
    // Identité may log these users in with an email link (amr "mail"), and
    // the federation must still let them reach "-mfa" with its email OTP.
    // Restore it when the partner's users move to their own IdP.
    // if (idpAmr?.includes("mail") || !isEmailVerifiedByPcf) {
    if (!isEmailVerifiedByPcf) {
      return undefined;
    }

    for (const [originalAcr, enrichedAcr] of Object.entries(
      this.acrEmailVerificationMapping,
    )) {
      if (
        spEssentialAcrValues.includes(enrichedAcr) &&
        supportedIdpAcr === originalAcr
      ) {
        return enrichedAcr;
      }
    }

    return undefined;
  }

  getInteractionAmr({
    idpAmr,
    isEmailVerifiedByPcf,
    isCrossDeviceAuthenticated,
  }: Pick<
    UserSession,
    "idpAmr" | "isEmailVerifiedByPcf" | "isCrossDeviceAuthenticated"
  >) {
    const hasIdpAmr = isArray(idpAmr) && !isEmpty(idpAmr);
    const amr = hasIdpAmr ? [...idpAmr] : [];

    if (hasIdpAmr && isEmailVerifiedByPcf && !amr.includes("mail")) {
      amr.push("mail");
    }

    if (isCrossDeviceAuthenticated) {
      amr.push("xda");
    }

    return isEmpty(amr) ? undefined : amr;
  }

  computeCanAcrBeSatisfiedByPcf({
    spEssentialAcr,
    idpAmr,
    isOtpEmailEnabled,
  }: {
    spEssentialAcr?: string;
    idpAmr?: string[];
    isOtpEmailEnabled: boolean;
  }) {
    const spEssentialAcrValues = spEssentialAcr?.split(" ") || [];
    // TEMPORARY: disabled for the partner's copy of the default IdP, see
    // getInteractionAcr. Restore it when they move to their own IdP.
    // if (idpAmr?.includes("mail")) {
    //   return false;
    // }
    if (!isOtpEmailEnabled) {
      return false;
    }
    return Object.values(this.acrEmailVerificationMapping).some((acr) =>
      spEssentialAcrValues.includes(acr),
    );
  }

  getFilteredAcrValues(
    requestedAcrValues: string[] | string | undefined,
  ): string[] {
    if (isEmpty(requestedAcrValues)) {
      return [];
    }

    let acrValuesAsArray: string[] = [];

    if (isString(requestedAcrValues)) {
      acrValuesAsArray = requestedAcrValues.split(" ");
    }

    if (isArray(requestedAcrValues)) {
      acrValuesAsArray = requestedAcrValues;
    }

    const { supportedAcrValues } =
      this.config.get<OidcProviderConfig>("OidcProvider");

    return intersection(acrValuesAsArray, Array.from(supportedAcrValues));
  }

  isEssentialAcrSatisfied(
    interaction: ExtendedInteraction,
    userSession: Pick<
      UserSession,
      | "idpAcr"
      | "isEmailVerifiedByPcf"
      | "idpAmr"
      | "isCrossDeviceAuthenticated"
    >,
  ) {
    const areThereEssentialAcrRequested =
      this.computeAreThereEssentialAcrRequested(interaction);

    if (!areThereEssentialAcrRequested) {
      return true;
    }

    const { acrClaims } = this.getFilteredAcrParamsFromInteraction(interaction);
    const spEssentialAcr =
      acrClaims?.value || acrClaims?.values?.join(" ") || undefined;

    const interactionAcr = this.getInteractionAcr({
      idpAcr: userSession.idpAcr,
      spEssentialAcr,
      isEmailVerifiedByPcf: userSession.isEmailVerifiedByPcf,
      idpAmr: userSession.idpAmr,
      isCrossDeviceAuthenticated: userSession.isCrossDeviceAuthenticated,
    });

    if (!interactionAcr) {
      return false;
    }

    const { acrValuesThatRequireNewSession } =
      this.config.get<OidcProviderConfig>("OidcProvider");
    if (acrValuesThatRequireNewSession.includes(interactionAcr)) {
      return false;
    }

    return true;
  }

  getFilteredAcrParamsFromInteraction(
    { params, prompt }: ExtendedInteraction,
    idpId?: string,
  ): { acrValues?: AcrValues; acrClaims?: AcrClaims } {
    if (prompt.name === "login" && prompt.reasons.includes("essential_acr")) {
      return {
        acrClaims: {
          essential: true,
          value: this.getFilteredAcrValues(
            get(prompt.details, "acr.value"),
          ).join(" "),
        },
      };
    }

    if (prompt.name === "login" && prompt.reasons.includes("essential_acrs")) {
      return {
        acrClaims: {
          essential: true,
          values: this.getFilteredAcrValues(get(prompt.details, "acr.values")),
        },
      };
    }

    if (isString(params?.acr_values)) {
      this.logger.warn({
        code: "oidc-acr:acr_values_params_present",
        acrValues: params.acr_values,
        promptDetails: prompt.details,
      });
      return {
        acrValues: this.getFilteredAcrValues(params.acr_values).join(" "),
      };
    }

    const defaultIdpId = this.config.get<AppConfig>("App").defaultIdpId;
    // this specific behavior is a legacy implementation and should be homogenized in the future
    if (idpId !== defaultIdpId) {
      return { acrValues: "eidas1" };
    }

    return {};
  }

  private computeAreThereEssentialAcrRequested(interaction: {
    prompt: ExtendedInteraction["prompt"];
  }): boolean {
    const { prompt } = interaction;
    if (prompt.name !== "login") {
      return false;
    }

    const containsEssentialAcrs =
      prompt.reasons.includes("essential_acr") ||
      prompt.reasons.includes("essential_acrs");

    if (!containsEssentialAcrs) {
      return false;
    }

    return true;
  }
}
