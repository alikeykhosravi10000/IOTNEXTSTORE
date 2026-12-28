
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CustomerRegisterDto {
  @IsString()
  @MinLength(10)
  @MaxLength(16)
  @Matches(/^[0-9۰-۹٠-٩+\s()-]+$/)
  phone!: string;

  @IsString()
  @Matches(/^[0-9۰-۹٠-٩]{6}$/)
  code!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;
}