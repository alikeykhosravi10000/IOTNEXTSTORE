
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

export class TransferStockDto {
  // One per user action; the same value again means "the same action"
  @IsUUID()
  idempotencyKey!: string;

  @IsUUID()
  variantId!: string;

  @IsUUID()
  sourceWarehouseId!: string;

  @IsUUID()
  destinationWarehouseId!: string;

  @IsInt()
  @Min(1)
  @Max(100000000)
  quantity!: number;

  @IsOptional()
  @IsString()
  @Length(1, 500)
  reason?: string;
}