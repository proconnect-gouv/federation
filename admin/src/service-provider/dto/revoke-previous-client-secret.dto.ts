import { IsString } from "class-validator";

export class RevokePreviousClientSecretDTO {
  @IsString()
  readonly name: string;
}
