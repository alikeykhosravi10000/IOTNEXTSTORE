import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';

import { CustomerAuthGuard } from '../auth/guards/customer-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

import { CreateProductReviewDto } from './dto/create-product-review.dto.js';
import { ProductReviewsService } from './product-reviews.service.js';

@Controller('products/:productId/reviews')
export class ProductReviewsController {
  constructor(
    private readonly productReviewsService: ProductReviewsService,
  ) {}

  @Get()
  findApproved(
    @Param('productId', new ParseUUIDPipe()) productId: string,
  ) {
    return this.productReviewsService.findApproved(productId);
  }

  @Post()
  @UseGuards(CustomerAuthGuard)
  create(
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductReviewDto,
  ) {
    return this.productReviewsService.create(
      productId,
      user.id,
      dto,
    );
  }
}
