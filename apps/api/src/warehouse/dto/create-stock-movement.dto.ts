
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

export class CreateStockMovementDto {
  // One per user action; the same value again means "the same action"
  @IsUUID()
  idempotencyKey!: string;

  @IsUUID()
  variantId!: string;

  @IsUUID()
  warehouseId!: string;

  @IsInt()
  @Min(1)
  @Max(100000000)
  quantity!: number;

  @IsOptional()
  @IsString()
  @Length(1, 500)
  reason?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  referenceType?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  referenceId?: string;
}