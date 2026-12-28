
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

import { ProductsService } from './products.service.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductVariantsService } from './product-variants.service.js';
import { ProductAttributesService } from './product-attributes.service.js';
import { ProductExcelService } from './product-excel.service.js';

import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ListProductsDto } from './dto/list-products.dto.js';

import { CreateProductImageDto } from './dto/create-product-image.dto.js';
import { UpdateProductImageDto } from './dto/update-product-image.dto.js';
import { ReorderProductImagesDto } from './dto/reorder-product-images.dto.js';

import { CreateProductVariantDto } from './dto/create-product-variant.dto.js';
import { UpdateProductVariantDto } from './dto/update-product-variant.dto.js';

import { CreateAttributeDto } from './dto/create-attribute.dto.js';
import { UpdateAttributeDto } from './dto/update-attribute.dto.js';
import { SetProductAttributesDto } from './dto/set-product-attributes.dto.js';

@Controller('admin/products')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'PRODUCT_MANAGER')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productImagesService: ProductImagesService,
    private readonly productVariantsService: ProductVariantsService,
    private readonly productAttributesService: ProductAttributesService,
    private readonly productExcelService: ProductExcelService,
  ) {}

  // =========================================
  // Excel import / export
  // =========================================

  @Get('import/template')
  async downloadImportTemplate(): Promise<StreamableFile> {
    const buffer = await this.productExcelService.createTemplate();

    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition:
        'attachment; filename="iotnext-products-template.xlsx"',
    });
  }
   
  // =========================================
  // Excel Preview
  // =========================================

  @Post('import/preview')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
      fileFilter: (_req, file, callback) => {
        if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
          callback(
            new BadRequestException('فقط فایل Excel با پسوند xlsx مجاز است.'),
            false,
          );
          return;
        }

        callback(null, true);
      },
    }),
  )
  async previewExcelImport(
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file?.buffer) {
      throw new BadRequestException('فایل Excel ارسال نشده است.');
    }

    return this.productExcelService.preview(file.buffer);
  }

  // =========================================
  // Excel Commit
  // =========================================

  @Post('import/commit')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
      fileFilter: (_req, file, callback) => {
        if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
          callback(
            new BadRequestException('فقط فایل Excel با پسوند xlsx مجاز است.'),
            false,
          );
          return;
        }

        callback(null, true);
      },
    }),
  )
  async commitExcelImport(
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file?.buffer) {
      throw new BadRequestException('فایل Excel ارسال نشده است.');
    }

    return this.productExcelService.commit(file.buffer);
  }

  // =========================================
  // Attribute definitions
  // =========================================

  @Get('attributes')
  findAttributeDefinitions() {
    return this.productAttributesService.findDefinitions();
  }

  @Post('attributes')
  createAttributeDefinition(
    @Body() dto: CreateAttributeDto,
  ) {
    return this.productAttributesService.createDefinition(dto);
  }

  @Patch('attributes/:attributeId')
  updateAttributeDefinition(
    @Param('attributeId', ParseUUIDPipe) attributeId: string,
    @Body() dto: UpdateAttributeDto,
  ) {
    return this.productAttributesService.updateDefinition(
      attributeId,
      dto,
    );
  }

  // =========================================
  // Product options
  // =========================================

  @Get('options')
  getOptions() {
    return this.productsService.getOptions();
  }

  // =========================================
  // Product CRUD and listing
  // =========================================

  @Get()
  findAll(@Query() query: ListProductsDto) {
    return this.productsService.findAll(query);
  }

  @Post()
  create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(id, dto);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('isActive') isActive: boolean,
  ) {
    return this.productsService.updateStatus(id, isActive);
  }

  // =========================================
  // Product images
  // =========================================

  @Get(':productId/images')
  findImages(
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.productImagesService.findAll(productId);
  }

  // Upload image file
  @Post(':productId/images/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const directory = join(
            process.cwd(),
            'uploads',
            'products',
          );

          mkdirSync(directory, { recursive: true });

          callback(null, directory);
        },

        filename: (_req, file, callback) => {
          const extensions: Record<string, string> = {
            'image/jpeg': '.jpg',
            'image/png': '.png',
            'image/webp': '.webp',
            'image/gif': '.gif',
          };

          const extension = extensions[file.mimetype];

          if (!extension) {
            callback(
              new BadRequestException(
                'Only JPG, PNG, WebP and GIF images are allowed',
              ),
              '',
            );
            return;
          }

          callback(
            null,
            `${randomUUID()}${extension}`,
          );
        },
      }),

      limits: {
        fileSize: 8 * 1024 * 1024,
      },

      fileFilter: (_req, file, callback) => {
        const allowedTypes = [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
        ];

        if (!allowedTypes.includes(file.mimetype)) {
          callback(
            new BadRequestException(
              'Only JPG, PNG, WebP and GIF images are allowed',
            ),
            false,
          );
          return;
        }

        callback(null, true);
      },
    }),
  )
  uploadImage(
    @Param('productId', ParseUUIDPipe) productId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('variantId') variantId?: string,
    @Body('alt') alt?: string,
  ) {
    return this.productImagesService.createUploaded(
      productId,
      file,
      {
        variantId,
        alt,
      },
    );
  }

  // Add image by URL
  @Post(':productId/images')
  createImage(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: CreateProductImageDto,
  ) {
    return this.productImagesService.create(
      productId,
      dto,
    );
  }

  // Reorder images
  @Patch(':productId/images/reorder')
  reorderImages(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: ReorderProductImagesDto,
  ) {
    return this.productImagesService.reorder(
      productId,
      dto,
    );
  }

  // Update image information
  @Patch(':productId/images/:imageId')
  updateImage(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Body() dto: UpdateProductImageDto,
  ) {
    return this.productImagesService.update(
      productId,
      imageId,
      dto,
    );
  }

  // Delete image
  @Delete(':productId/images/:imageId')
  deleteImage(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.productImagesService.remove(
      productId,
      imageId,
    );
  }

  // =========================================
  // Product variants
  // =========================================

  @Get(':productId/variants')
  findVariants(
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.productVariantsService.findAll(productId);
  }

  @Post(':productId/variants')
  createVariant(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: CreateProductVariantDto,
  ) {
    return this.productVariantsService.create(
      productId,
      dto,
    );
  }

  @Patch(':productId/variants/:variantId')
  updateVariant(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateProductVariantDto,
  ) {
    return this.productVariantsService.update(
      productId,
      variantId,
      dto,
    );
  }

  @Patch(':productId/variants/:variantId/status')
  updateVariantStatus(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body('isActive') isActive: boolean,
  ) {
    return this.productVariantsService.updateStatus(
      productId,
      variantId,
      isActive,
    );
  }

  // =========================================
  // Product attributes
  // =========================================

  @Get(':productId/attributes')
  getProductAttributes(
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.productAttributesService.getProductAttributes(
      productId,
    );
  }

  @Put(':productId/attributes')
  setProductAttributes(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SetProductAttributesDto,
  ) {
    return this.productAttributesService.setProductAttributes(
      productId,
      dto,
    );
  }

  // =========================================
  // Variant attributes
  // =========================================

  @Get(':productId/variants/:variantId/attributes')
  getVariantAttributes(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.productAttributesService.getVariantAttributes(
      productId,
      variantId,
    );
  }

  @Put(':productId/variants/:variantId/attributes')
  setVariantAttributes(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: SetProductAttributesDto,
  ) {
    return this.productAttributesService.setVariantAttributes(
      productId,
      variantId,
      dto,
    );
  }
}