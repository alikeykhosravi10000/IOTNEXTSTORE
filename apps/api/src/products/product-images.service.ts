
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { basename, join } from 'node:path';
import { unlink } from 'node:fs/promises';

import { PrismaService } from '../prisma/prisma.service.js';

import { CreateProductImageDto } from './dto/create-product-image.dto.js';
import { UpdateProductImageDto } from './dto/update-product-image.dto.js';
import { ReorderProductImagesDto } from './dto/reorder-product-images.dto.js';

@Injectable()
export class ProductImagesService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensureProductExists(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }
  }

  private async ensureVariantBelongsToProduct(
    productId: string,
    variantId: string | null,
  ) {
    if (!variantId) return;

    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        productId,
      },
      select: { id: true },
    });

    if (!variant) {
      throw new BadRequestException(
        'Selected variant does not belong to this product',
      );
    }
  }

  private async deleteLocalFile(url: string) {
    try {
      const pathname = new URL(
        url,
        'http://localhost',
      ).pathname;

      if (!pathname.startsWith('/uploads/products/')) {
        return;
      }

      const filename = basename(pathname);

      if (!filename || filename === '.' || filename === '..') {
        return;
      }

      const filePath = join(
        process.cwd(),
        'uploads',
        'products',
        filename,
      );

      await unlink(filePath);
    } catch {
      // Missing files do not prevent database operations.
    }
  }

  private isValidImage(buffer: Buffer): boolean {
    if (buffer.length < 12) return false;

    const isJpeg =
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;

    const isPng =
      buffer.subarray(0, 8).equals(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      );

    const isGif =
      buffer.toString('ascii', 0, 6) === 'GIF87a' ||
      buffer.toString('ascii', 0, 6) === 'GIF89a';

    const isWebp =
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';

    return isJpeg || isPng || isGif || isWebp;
  }

  async findAll(productId: string) {
    await this.ensureProductExists(productId);

    return this.prisma.productImage.findMany({
      where: { productId },
      orderBy: [
        { sortOrder: 'asc' },
        { createdAt: 'asc' },
      ],
    });
  }

  async create(
    productId: string,
    dto: CreateProductImageDto,
  ) {
    await this.ensureProductExists(productId);

    await this.ensureVariantBelongsToProduct(
      productId,
      dto.variantId ?? null,
    );

    return this.prisma.productImage.create({
      data: {
        productId,
        url: dto.url,
        alt: dto.alt,
        variantId: dto.variantId,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async createUploaded(
    productId: string,
    file: Express.Multer.File | undefined,
    options: {
      variantId?: string;
      alt?: string;
    },
  ) {
    if (!file) {
      throw new BadRequestException('Image file is required');
    }

    try {
      await this.ensureProductExists(productId);

      await this.ensureVariantBelongsToProduct(
        productId,
        options.variantId ?? null,
      );

      const buffer = await import('node:fs/promises').then(
        ({ readFile }) => readFile(file.path),
      );

      if (!this.isValidImage(buffer)) {
        throw new BadRequestException(
          'Invalid image file content',
        );
      }

      const port = Number(process.env.PORT) || 3001;
      const baseUrl = (
        process.env.API_PUBLIC_URL ||
        `http://localhost:${port}`
      ).replace(/\/+$/, '');

      const url = `${baseUrl}/uploads/products/${file.filename}`;

      return await this.prisma.productImage.create({
        data: {
          productId,
          url,
          alt: options.alt?.trim() || null,
          variantId: options.variantId || null,
          sortOrder: 0,
        },
      });
    } catch (error) {
      try {
        await unlink(file.path);
      } catch {
        // Ignore cleanup errors.
      }

      throw error;
    }
  }

  async update(
    productId: string,
    imageId: string,
    dto: UpdateProductImageDto,
  ) {
    const image = await this.prisma.productImage.findFirst({
      where: {
        id: imageId,
        productId,
      },
    });

    if (!image) {
      throw new NotFoundException('Product image not found');
    }

    if (dto.variantId !== undefined) {
      await this.ensureVariantBelongsToProduct(
        productId,
        dto.variantId,
      );
    }

    return this.prisma.productImage.update({
      where: { id: imageId },
      data: {
        ...(dto.url !== undefined ? { url: dto.url } : {}),
        ...(dto.alt !== undefined ? { alt: dto.alt } : {}),
        ...(dto.variantId !== undefined
          ? { variantId: dto.variantId }
          : {}),
        ...(dto.sortOrder !== undefined
          ? { sortOrder: dto.sortOrder }
          : {}),
      },
    });
  }

  async remove(productId: string, imageId: string) {
    const image = await this.prisma.productImage.findFirst({
      where: {
        id: imageId,
        productId,
      },
    });

    if (!image) {
      throw new NotFoundException('Product image not found');
    }

    await this.prisma.productImage.delete({
      where: { id: imageId },
    });

    await this.deleteLocalFile(image.url);

    return {
      success: true,
      message: 'Product image deleted successfully',
    };
  }

  async reorder(
    productId: string,
    dto: ReorderProductImagesDto,
  ) {
    await this.ensureProductExists(productId);

    const images = await this.prisma.productImage.findMany({
      where: { productId },
      select: { id: true },
    });

    if (images.length !== dto.imageIds.length) {
      throw new BadRequestException(
        'The image ID list must contain every image of this product exactly once',
      );
    }

    const existingIds = new Set(
      images.map((image) => image.id),
    );

    if (!dto.imageIds.every((id) => existingIds.has(id))) {
      throw new BadRequestException(
        'One or more image IDs do not belong to this product',
      );
    }

    await this.prisma.$transaction(
      dto.imageIds.map((id, index) =>
        this.prisma.productImage.updateMany({
          where: {
            id,
            productId,
          },
          data: {
            sortOrder: index,
          },
        }),
      ),
    );

    return this.findAll(productId);
  }
}