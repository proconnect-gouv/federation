import { IsBoolean, IsNumber, Matches } from "class-validator";

const URL_REGEX = /^https?:\/\/[^/].+$/;

export class OidcClientConfig {
  @IsNumber()
  readonly timeout: number;

  @Matches(URL_REGEX)
  readonly redirectUri: string;

  @Matches(URL_REGEX)
  readonly postLogoutRedirectUri: string;

  @IsBoolean()
  readonly enableHyyyperbridge: boolean;
}
