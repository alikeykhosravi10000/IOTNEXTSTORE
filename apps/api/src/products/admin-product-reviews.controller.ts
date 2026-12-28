import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

import { ProductReviewsService } from './product-reviews.service.js';

@Controller('admin/product-reviews')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'PRODUCT_MANAGER')
export class AdminProductReviewsController {
  constructor(
    private readonly productReviewsService: ProductReviewsService,
  ) {}

  @Get('pending')
  findPending() {
    return this.productReviewsService.findPending();
  }

  @Patch(':id/approve')
  approve(
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.productReviewsService.approve(id);
  }
}
