import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';

import { ProductsController } from './products.controller.js';
import { PublicProductsController } from './public-products.controller.js';
import { ProductReviewsController } from './product-reviews.controller.js';
import { AdminProductReviewsController } from './admin-product-reviews.controller.js';

import { ProductsService } from './products.service.js';
import { PublicProductsService } from './public-products.service.js';
import { ProductReviewsService } from './product-reviews.service.js';

import { ProductImagesService } from './product-images.service.js';
import { ProductVariantsService } from './product-variants.service.js';
import { ProductAttributesService } from './product-attributes.service.js';
import { ProductExcelService } from './product-excel.service.js';

@Module({
  imports: [AuthModule],

  controllers: [
    ProductsController,
    PublicProductsController,
    ProductReviewsController,
    AdminProductReviewsController,
  ],

  providers: [
    ProductsService,
    PublicProductsService,
    ProductReviewsService,
    ProductImagesService,
    ProductVariantsService,
    ProductAttributesService,
    ProductExcelService,
  ],

  exports: [
    ProductsService,
    PublicProductsService,
    ProductReviewsService,
    ProductImagesService,
    ProductVariantsService,
    ProductAttributesService,
    ProductExcelService,
  ],
})
export class ProductsModule {}
