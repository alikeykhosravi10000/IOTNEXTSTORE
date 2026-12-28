
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

import { CreateAttributeDto } from './dto/create-attribute.dto.js';
import { UpdateAttributeDto } from './dto/update-attribute.dto.js';
import { SetProductAttributesDto } from './dto/set-product-attributes.dto.js';

@Injectable()
export class ProductAttributesService {
  constructor(private readonly prisma: PrismaService) {}

  async findDefinitions() {
    return this.prisma.attributeDefinition.findMany({
      orderBy: [
        { sortOrder: 'asc' },
        { name: 'asc' },
      ],
    });
  }

  async createDefinition(dto: CreateAttributeDto) {
    try {
      return await this.prisma.attributeDefinition.create({
        data: {
          code: dto.code,
          name: dto.name,
          dataType: dto.dataType ?? 'TEXT',
          unit: dto.unit,
          isFilterable: dto.isFilterable ?? false,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Attribute code already exists',
        );
      }

      throw error;
    }
  }

  async updateDefinition(
    attributeId: string,
    dto: UpdateAttributeDto,
  ) {
    const attribute =
      await this.prisma.attributeDefinition.findUnique({
        where: { id: attributeId },
        select: { id: true },
      });

    if (!attribute) {
      throw new NotFoundException('Attribute not found');
    }

    try {
      return await this.prisma.attributeDefinition.update({
        where: { id: attributeId },
        data: {
          ...(dto.code !== undefined ? { code: dto.code } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.dataType !== undefined
            ? { dataType: dto.dataType }
            : {}),
          ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
          ...(dto.isFilterable !== undefined
            ? { isFilterable: dto.isFilterable }
            : {}),
          ...(dto.isActive !== undefined
            ? { isActive: dto.isActive }
            : {}),
          ...(dto.sortOrder !== undefined
            ? { sortOrder: dto.sortOrder }
            : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Attribute code already exists',
        );
      }

      throw error;
    }
  }

  private async validateAttributes(
    attributes: SetProductAttributesDto['attributes'],
  ) {
    const ids = attributes.map((item) => item.attributeId);

    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        'Duplicate attributes are not allowed',
      );
    }

    if (ids.length === 0) return;

    const definitions =
      await this.prisma.attributeDefinition.findMany({
        where: {
          id: { in: ids },
          isActive: true,
        },
        select: { id: true },
      });

    if (definitions.length !== ids.length) {
      throw new BadRequestException(
        'One or more attributes do not exist or are inactive',
      );
    }
  }

  async getProductAttributes(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return this.prisma.productAttributeValue.findMany({
      where: { productId },
      include: { attribute: true },
      orderBy: { attribute: { sortOrder: 'asc' } },
    });
  }

  async setProductAttributes(
    productId: string,
    dto: SetProductAttributesDto,
  ) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    await this.validateAttributes(dto.attributes);

    await this.prisma.$transaction(async (tx) => {
      await tx.productAttributeValue.deleteMany({
        where: { productId },
      });

      if (dto.attributes.length > 0) {
        await tx.productAttributeValue.createMany({
          data: dto.attributes.map((item) => ({
            productId,
            attributeId: item.attributeId,
            value: item.value,
          })),
        });
      }
    });

    return this.getProductAttributes(productId);
  }

  async getVariantAttributes(
    productId: string,
    variantId: string,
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

    return this.prisma.variantAttributeValue.findMany({
      where: { variantId },
      include: { attribute: true },
      orderBy: { attribute: { sortOrder: 'asc' } },
    });
  }

  async setVariantAttributes(
    productId: string,
    variantId: string,
    dto: SetProductAttributesDto,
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

    await this.validateAttributes(dto.attributes);

    await this.prisma.$transaction(async (tx) => {
      await tx.variantAttributeValue.deleteMany({
        where: { variantId },
      });

      if (dto.attributes.length > 0) {
        await tx.variantAttributeValue.createMany({
          data: dto.attributes.map((item) => ({
            variantId,
            attributeId: item.attributeId,
            value: item.value,
          })),
        });
      }
    });

    return this.getVariantAttributes(productId, variantId);
  }
}