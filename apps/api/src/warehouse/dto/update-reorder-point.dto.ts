
import {
  IsInt,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class UpdateReorderPointDto {
  @IsUUID()
  variantId!: string;

  @IsUUID()
  warehouseId!: string;

  @IsInt()
  @Min(0)
  @Max(100000000)
  reorderPoint!: number;
}