
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CustomerPasswordResetDto {
  @IsString()
  @MinLength(10)
  @MaxLength(16)
  @Matches(/^[0-9۰-۹٠-٩+\s()-]+$/, {
    message: 'Invalid mobile number format',
  })
  phone!: string;

  @IsString()
  @Matches(/^[0-9۰-۹٠-٩]{6}$/, {
    message: 'Verification code must contain 6 digits',
  })
  code!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}