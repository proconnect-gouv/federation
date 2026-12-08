import { HttpStatus } from "@nestjs/common";
import { ErrorCode } from "../enums";
import { XdaBaseException } from "./xda-base.exception";

export class XdaTooManyRequests extends XdaBaseException {
  public code = ErrorCode.XDA_TOO_MANY_REQUESTS;
  public http_status_code = HttpStatus.TOO_MANY_REQUESTS;

  public error = "access_denied";
  public error_description = "too many cross device authentication requests";

  public title = "Trop de demandes de vérification";
  public description =
    "Vous avez effectué trop de demandes de vérification de nouvel appareil. Validez ou refusez vos demandes en attente depuis votre appareil vérifié, ou réessayez dans quelques minutes.";
}
