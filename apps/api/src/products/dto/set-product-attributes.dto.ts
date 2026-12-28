
import {
  ArrayMaxSize,
  IsArray,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';

export class ProductAttributeValueDto {
  @IsUUID()
  attributeId!: string;

  @IsString()
  @MaxLength(1000)
  value!: string;
}

export class SetProductAttributesDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeValueDto)
  attributes!: ProductAttributeValueDto[];
}