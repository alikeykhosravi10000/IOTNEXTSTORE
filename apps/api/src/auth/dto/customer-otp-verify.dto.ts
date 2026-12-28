
import {
  IsEnum,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { CustomerOtpPurpose } from './customer-otp-purpose.enum.js';

export class CustomerOtpVerifyDto {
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

  @IsEnum(CustomerOtpPurpose)
  purpose!: CustomerOtpPurpose;
}