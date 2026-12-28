
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

import { CreateProductVariantDto } from './dto/create-product-variant.dto.js';
import { UpdateProductVariantDto } from './dto/update-product-variant.dto.js';

@Injectable()
export class ProductVariantsService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensureProduct(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }
  }

  async findAll(productId: string) {
    await this.ensureProduct(productId);

    return this.prisma.productVariant.findMany({
      where: { productId },
      include: {
        attributeValues: {
          include: { attribute: true },
        },
        images: true,
      },
      orderBy: [
        { isDefault: 'desc' },
        { createdAt: 'asc' },
      ],
    });
  }

  async create(
    productId: string,
    dto: CreateProductVariantDto,
  ) {
    await this.ensureProduct(productId);

    try {
      return await this.prisma.productVariant.create({
        data: {
          productId,
          sku: dto.sku,
          barcode: dto.barcode,
          name: dto.name,
          price: dto.price,
          compareAtPrice: dto.compareAtPrice,
          costPrice: dto.costPrice,
          currencyCode: dto.currencyCode ?? 'IRT',
          weightGrams: dto.weightGrams,
          isActive: dto.isActive ?? true,
          isDefault: false,
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('SKU already exists');
      }

      throw error;
    }
  }

  async update(
    productId: string,
    variantId: string,
    dto: UpdateProductVariantDto,
  ) {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        productId,
      },
      select: { id: true },
    });

    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }

    try {
      return await this.prisma.productVariant.update({
        where: { id: variantId },
        data: {
          ...(dto.sku !== undefined ? { sku: dto.sku } : {}),
          ...(dto.barcode !== undefined
            ? { barcode: dto.barcode }
            : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.compareAtPrice !== undefined
            ? { compareAtPrice: dto.compareAtPrice }
            : {}),
          ...(dto.costPrice !== undefined
            ? { costPrice: dto.costPrice }
            : {}),
          ...(dto.currencyCode !== undefined
            ? { currencyCode: dto.currencyCode }
            : {}),
          ...(dto.weightGrams !== undefined
            ? { weightGrams: dto.weightGrams }
            : {}),
          ...(dto.isActive !== undefined
            ? { isActive: dto.isActive }
            : {}),
        },
        include: {
          attributeValues: {
            include: { attribute: true },
          },
          images: true,
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('SKU already exists');
      }

      throw error;
    }
  }

  async updateStatus(
    productId: string,
    variantId: string,
    isActive: boolean,
  ) {
    const result = await this.prisma.productVariant.updateMany({
      where: {
        id: variantId,
        productId,
      },
      data: { isActive },
    });

    if (result.count === 0) {
      throw new NotFoundException('Product variant not found');
    }

    return this.prisma.productVariant.findUnique({
      where: { id: variantId },
    });
  }
}