import { Transform } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from "class-validator";

const URL_REGEX = /^https?:\/\/[^/].+$/;

export class ServiceProviderAdapterMongoDTO {
  @IsBoolean()
  readonly active: boolean;

  @IsString()
  readonly key: string;

  @IsString()
  readonly name: string;

  @IsString()
  @MinLength(32)
  readonly client_secret: string;

  @IsOptional()
  @IsString()
  @MinLength(32)
  readonly previous_client_secret?: string;

  @IsOptional()
  @IsDate()
  readonly previous_client_secret_expires_at?: Date;

  @IsArray()
  @Matches(URL_REGEX, { each: true })
  readonly redirect_uris: string[];

  @IsArray()
  @Matches(URL_REGEX, { each: true })
  readonly post_logout_redirect_uris: string[];

  @IsArray()
  @IsString({ each: true })
  readonly scopes: string[];

  @IsString()
  @IsIn(["ES256", "RS256", "HS256"])
  readonly id_token_signed_response_alg: "ES256" | "RS256" | "HS256";

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value || undefined)
  readonly userinfo_signed_response_alg?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => value || undefined)
  readonly introspection_signed_response_alg?: string;

  // 'public' = sp that accepts public servants only
  // 'private' = sp that also accepts private sector employees
  @IsString()
  @IsIn(["private", "public"])
  readonly type: "private" | "public";

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => value || undefined)
  readonly response_types?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => value || undefined)
  readonly grant_types?: string[];

  @IsBoolean()
  readonly isXdaEnabled: boolean;
}
