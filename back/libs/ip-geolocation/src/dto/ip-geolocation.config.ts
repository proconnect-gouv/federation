import { IsBoolean, IsInt, IsPositive, IsString, IsUrl } from "class-validator";

export class IpGeolocationConfig {
  @IsUrl()
  readonly baseUrl: string;

  @IsString()
  readonly accountId: string;

  @IsString()
  readonly licenseKey: string;

  @IsBoolean()
  readonly shouldMockApi: boolean;

  @IsInt()
  @IsPositive()
  readonly timeoutInMs: number;
}
