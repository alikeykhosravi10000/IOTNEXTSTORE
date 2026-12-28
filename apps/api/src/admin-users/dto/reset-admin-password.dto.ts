
import {
  IsString,
  MinLength,
  MaxLength,
} from 'class-validator';

export class ResetAdminPasswordDto {
  @IsString()
  @MinLength(12, {
    message: 'رمز عبور باید حداقل ۱۲ کاراکتر باشد',
  })
  @MaxLength(128, {
    message: 'رمز عبور نمی‌تواند بیشتر از ۱۲۸ کاراکتر باشد',
  })
  password!: string;
}