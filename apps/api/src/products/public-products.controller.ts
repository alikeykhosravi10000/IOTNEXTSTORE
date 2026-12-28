
import {
  Controller,
  Get,
  Param,
  Query,
} from '@nestjs/common';

import { PublicProductsService } from './public-products.service.js';
import { PublicListProductsDto } from './dto/public-list-products.dto.js';

@Controller('products')
export class PublicProductsController {
  constructor(
    private readonly publicProductsService: PublicProductsService,
  ) {}

  @Get()
  findAll(
    @Query() query: PublicListProductsDto,
  ) {
    return this.publicProductsService.findAll(query);
  }

  @Get('categories')
  findCategories() {
    return this.publicProductsService.findCategories();
  }

  @Get(':slug')
  findOne(
    @Param('slug') slug: string,
  ) {
    return this.publicProductsService.findOneBySlug(slug);
  }
}