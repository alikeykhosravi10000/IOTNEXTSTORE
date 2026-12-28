
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CustomerLoginDto {
  @IsString()
  @MinLength(10)
  @MaxLength(16)
  @Matches(/^[0-9۰-۹٠-٩+\s()-]+$/, {
    message: 'Invalid mobile number format',
  })
  phone!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}