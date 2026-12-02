import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
} from "class-validator";
import { type Configuration } from "oidc-provider";
import { OidcProviderPrompt } from "../enums";

export class OidcProviderConfig {
  @IsString()
  readonly prefix: string;

  @IsString()
  readonly issuer: string;

  @IsObject()
  readonly routes: Configuration["routes"];

  @IsObject()
  readonly cookies: Configuration["cookies"];

  @IsArray()
  readonly supportedAcrValues: Configuration["acrValues"];

  @IsObject()
  readonly jwks: Configuration["jwks"];

  @IsNumber()
  readonly timeout: number;

  @IsArray()
  @IsEnum(OidcProviderPrompt, { each: true })
  readonly forcedPrompt: OidcProviderPrompt[];

  @IsArray()
  @IsEnum(OidcProviderPrompt, { each: true })
  readonly allowedPrompt: OidcProviderPrompt[];

  @IsBoolean()
  @IsOptional()
  readonly isLocalhostAllowed?: boolean;

  @IsUrl()
  readonly errorUriBase?: string;

  @IsArray()
  @IsString({ each: true })
  readonly acrValuesThatRequireNewSession: string[];

  /**
   * The scopes clients can request, and the claims each one releases.
   */
  @IsObject()
  readonly advertisedClaims: Record<string, string[]>;

  /**
   * Scopes processed exactly like advertisedClaims, but left out of the
   * discovery document: OpenID Connect Discovery 1.0 §3 lets a provider not
   * advertise some of the scopes it supports.
   */
  @IsObject()
  readonly unadvertisedClaims: Record<string, string[]>;
}
