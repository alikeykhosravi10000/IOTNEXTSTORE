import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import { Transform } from 'class-transformer';

export class CreateOrderDto {
  @IsOptional()
  @IsUUID()
  addressId?: string;

  @ValidateIf((dto) => !dto.addressId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  recipient?: string;

  @ValidateIf((dto) => !dto.addressId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  @Matches(/^[0-9+\-()\s]{7,30}$/)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  phone?: string;

  @ValidateIf((dto) => !dto.addressId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  province?: string;

  @ValidateIf((dto) => !dto.addressId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  postalCode?: string;

  @ValidateIf((dto) => !dto.addressId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  addressLine?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  customerNote?: string;
}
