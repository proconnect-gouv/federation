import { HttpStatus } from "@nestjs/common";
import { ErrorCode } from "../enums";
import { XdaBaseException } from "./xda-base.exception";

export class XdaReviewerSessionInvalid extends XdaBaseException {
  public code = ErrorCode.XDA_REVIEWER_SESSION_INVALID;
  public http_status_code = HttpStatus.FORBIDDEN;

  public error = "access_denied";
  public error_description =
    "the session that approved the cross device authentication request cannot be shared";

  public title = "Session du poste sécurisé indisponible";
  public description =
    "L’ordinateur sécurisé qui a validé cette demande n’est plus actif ou ne correspond pas à votre connexion. Veuillez recommencer en revenant sur le service.";
}
