
import {
  IsString,
  Length,
  Matches,
} from 'class-validator';

export class CreateWarehouseDto {
  @IsString()
  @Length(2, 50)
  @Matches(/^[A-Za-z0-9_-]+$/)
  code!: string;

  @IsString()
  @Length(2, 150)
  name!: string;
}