
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';

import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ListProductsDto } from './dto/list-products.dto.js';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly productInclude = {
    brand: true,
    categories: {
      include: {
        category: true,
      },
    },
    images: {
      orderBy: {
        sortOrder: 'asc' as const,
      },
    },
    variants: {
      orderBy: [
        {
          isDefault: 'desc' as const,
        },
        {
          createdAt: 'asc' as const,
        },
      ],
    },
  };

  async findAll(query: ListProductsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const allowedSortFields = [
      'createdAt',
      'updatedAt',
      'name',
      'slug',
    ] as const;

    const sortBy = allowedSortFields.includes(
      query.sortBy as (typeof allowedSortFields)[number],
    )
      ? query.sortBy!
      : 'createdAt';

    const sortOrder =
      query.sortOrder === 'asc' ? 'asc' : 'desc';

    const where = {
      ...(typeof query.isActive === 'boolean'
        ? { isActive: query.isActive }
        : {}),

      ...(query.brandId
        ? { brandId: query.brandId }
        : {}),

      ...(query.categoryId
        ? {
            categories: {
              some: {
                categoryId: query.categoryId,
              },
            },
          }
        : {}),

      ...(query.search
        ? {
            OR: [
              {
                name: {
                  contains: query.search,
                },
              },
              {
                slug: {
                  contains: query.search,
                },
              },
              {
                variants: {
                  some: {
                    sku: {
                      contains: query.search,
                    },
                  },
                },
              },
              {
                variants: {
                  some: {
                    barcode: {
                      contains: query.search,
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: this.productInclude,
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),

      this.prisma.product.count({
        where,
      }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: this.productInclude,
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  async create(dto: CreateProductDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.brandId) {
          const brand = await tx.brand.findUnique({
            where: { id: dto.brandId },
            select: { id: true, isActive: true },
          });

          if (!brand || !brand.isActive) {
            throw new BadRequestException(
              'Selected brand does not exist or is inactive',
            );
          }
        }

        const categoryIds = dto.categoryIds ?? [];

        if (categoryIds.length > 0) {
          const categories = await tx.category.findMany({
            where: {
              id: { in: categoryIds },
              isActive: true,
            },
            select: { id: true },
          });

          if (categories.length !== categoryIds.length) {
            throw new BadRequestException(
              'One or more selected categories do not exist or are inactive',
            );
          }
        }

        const product = await tx.product.create({
          data: {
            name: dto.name,
            slug: dto.slug,
            shortDescription: dto.shortDescription,
            description: dto.description,
            isActive: dto.isActive ?? true,

            ...(dto.brandId
              ? {
                  brand: {
                    connect: { id: dto.brandId },
                  },
                }
              : {}),

            categories: {
              create: categoryIds.map((categoryId) => ({
                category: {
                  connect: { id: categoryId },
                },
              })),
            },

            variants: {
              create: {
                sku: dto.variant.sku,
                barcode: dto.variant.barcode,
                name: dto.variant.name,
                price: dto.variant.price,
                compareAtPrice:
                  dto.variant.compareAtPrice,
                costPrice: dto.variant.costPrice,
                currencyCode:
                  dto.variant.currencyCode ?? 'IRT',
                weightGrams: dto.variant.weightGrams,
                isActive: dto.variant.isActive ?? true,
                isDefault: true,
              },
            },
          },
          include: this.productInclude,
        });

        return product;
      });
    } catch (error) {
      if (
        error instanceof
        BadRequestException
      ) {
        throw error;
      }

      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A product or variant with this slug or SKU already exists',
        );
      }

      throw error;
    }
  }

  async update(id: string, dto: UpdateProductDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.product.findUnique({
          where: { id },
          select: { id: true },
        });

        if (!existing) {
          throw new NotFoundException('Product not found');
        }

        if (dto.brandId) {
          const brand = await tx.brand.findUnique({
            where: { id: dto.brandId },
            select: { id: true, isActive: true },
          });

          if (!brand || !brand.isActive) {
            throw new BadRequestException(
              'Selected brand does not exist or is inactive',
            );
          }
        }

        if (dto.categoryIds !== undefined) {
          if (dto.categoryIds.length > 0) {
            const categories = await tx.category.findMany({
              where: {
                id: { in: dto.categoryIds },
                isActive: true,
              },
              select: { id: true },
            });

            if (categories.length !== dto.categoryIds.length) {
              throw new BadRequestException(
                'One or more selected categories do not exist or are inactive',
              );
            }
          }

          await tx.productCategory.deleteMany({
            where: { productId: id },
          });

          for (const categoryId of dto.categoryIds) {
            await tx.productCategory.create({
              data: {
                productId: id,
                categoryId,
              },
            });
          }
        }

        if (dto.variant) {
          const defaultVariant =
            await tx.productVariant.findFirst({
              where: {
                productId: id,
                isDefault: true,
              },
              select: { id: true },
            });

          if (!defaultVariant) {
            throw new BadRequestException(
              'Default product variant not found',
            );
          }

          await tx.productVariant.update({
            where: {
              id: defaultVariant.id,
            },
            data: {
              ...(dto.variant.sku !== undefined
                ? { sku: dto.variant.sku }
                : {}),
              ...(dto.variant.barcode !== undefined
                ? { barcode: dto.variant.barcode }
                : {}),
              ...(dto.variant.name !== undefined
                ? { name: dto.variant.name }
                : {}),
              ...(dto.variant.price !== undefined
                ? { price: dto.variant.price }
                : {}),
              ...(dto.variant.compareAtPrice !== undefined
                ? { compareAtPrice: dto.variant.compareAtPrice }
                : {}),
              ...(dto.variant.costPrice !== undefined
                ? { costPrice: dto.variant.costPrice }
                : {}),
              ...(dto.variant.currencyCode !== undefined
                ? { currencyCode: dto.variant.currencyCode }
                : {}),
              ...(dto.variant.weightGrams !== undefined
                ? { weightGrams: dto.variant.weightGrams }
                : {}),
              ...(dto.variant.isActive !== undefined
                ? { isActive: dto.variant.isActive }
                : {}),
            },
          });
        }

        return tx.product.update({
          where: { id },
          data: {
            ...(dto.name !== undefined
              ? { name: dto.name }
              : {}),
            ...(dto.slug !== undefined
              ? { slug: dto.slug }
              : {}),
            ...(dto.shortDescription !== undefined
              ? { shortDescription: dto.shortDescription }
              : {}),
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
            ...(dto.isActive !== undefined
              ? { isActive: dto.isActive }
              : {}),
            ...(dto.brandId !== undefined
              ? {
                  brand: dto.brandId
                    ? { connect: { id: dto.brandId } }
                    : { disconnect: true },
                }
              : {}),
          },
          include: this.productInclude,
        });
      });
    } catch (error) {
      if (
        error instanceof
          NotFoundException ||
        error instanceof
          BadRequestException
      ) {
        throw error;
      }

      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A product or variant with this slug or SKU already exists',
        );
      }

      throw error;
    }
  }

  async updateStatus(id: string, isActive: boolean) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return this.prisma.product.update({
      where: { id },
      data: { isActive },
      include: this.productInclude,
    });
  }

  async getOptions() {
    const [brands, categories] = await Promise.all([
      this.prisma.brand.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          slug: true,
        },
        orderBy: { name: 'asc' },
      }),

      this.prisma.category.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          slug: true,
          parentId: true,
        },
        orderBy: [
          { sortOrder: 'asc' },
          { name: 'asc' },
        ],
      }),
    ]);

    return {
      brands,
      categories,
    };
  }
}