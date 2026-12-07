import { Type } from "class-transformer";
import { IsAscii, IsInt, IsString, Min } from "class-validator";

export class SelectEmojisDto {
  // Position of the selected series among the ones displayed to the reviewer
  @Type(() => Number)
  @IsInt()
  @Min(0)
  readonly choiceIndex: number;

  @IsString()
  @IsAscii()
  readonly csrfToken: string;
}
