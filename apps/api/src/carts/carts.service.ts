
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';

@Injectable()
export class CartsService {
  constructor(private readonly prisma: PrismaService) {}

  private async getActiveCart(userId: string) {
    let cart = await this.prisma.cart.findFirst({
      where: {
        userId,
        status: 'ACTIVE',
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!cart) {
      cart = await this.prisma.cart.create({
        data: {
          userId,
          status: 'ACTIVE',
        },
      });
    }

    return cart;
  }

  private async getAvailableStock(variantId: string): Promise<number> {
    const inventories = await this.prisma.inventory.findMany({
      where: {
        variantId,
        warehouse: {
          isActive: true,
        },
      },
      select: {
        quantityOnHand: true,
        quantityReserved: true,
      },
    });

    return inventories.reduce(
      (total, inventory) =>
        total +
        Math.max(
          0,
          inventory.quantityOnHand - inventory.quantityReserved,
        ),
      0,
    );
  }

  private async validateVariant(variantId: string) {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        isActive: true,
        product: {
          isActive: true,
        },
      },
      select: {
        id: true,
        name: true,
        sku: true,
        price: true,
        compareAtPrice: true,
        currencyCode: true,
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            isActive: true,
            images: {
              orderBy: {
                sortOrder: 'asc',
              },
              take: 1,
              select: {
                url: true,
                alt: true,
              },
            },
          },
        },
      },
    });

    if (!variant) {
      throw new NotFoundException(
        'محصول یا تنوع انتخاب‌شده وجود ندارد یا غیرفعال است.',
      );
    }

    return variant;
  }

  private async formatCart(cartId: string) {
    const cart = await this.prisma.cart.findUnique({
      where: {
        id: cartId,
      },
      include: {
        items: {
          orderBy: {
            createdAt: 'asc',
          },
          include: {
            variant: {
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    isActive: true,
                    images: {
                      orderBy: {
                        sortOrder: 'asc',
                      },
                      take: 1,
                      select: {
                        url: true,
                        alt: true,
                      },
                    },
                  },
                },
                inventories: {
                  where: {
                    warehouse: {
                      isActive: true,
                    },
                  },
                  select: {
                    quantityOnHand: true,
                    quantityReserved: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!cart) {
      throw new NotFoundException('سبد خرید پیدا نشد.');
    }

    const items = cart.items.map((item) => {
      const availableStock = item.variant.inventories.reduce(
        (total, inventory) =>
          total +
          Math.max(
            0,
            inventory.quantityOnHand - inventory.quantityReserved,
          ),
        0,
      );

      const price = Number(item.variant.price);
      const lineTotal = price * item.quantity;

      return {
        id: item.id,
        variantId: item.variantId,
        quantity: item.quantity,
        product: item.variant.product,
        variant: {
          id: item.variant.id,
          name: item.variant.name,
          sku: item.variant.sku,
          price: item.variant.price.toString(),
          compareAtPrice:
            item.variant.compareAtPrice?.toString() ?? null,
          currencyCode: item.variant.currencyCode,
        },
        image: item.variant.product.images[0] ?? null,
        availableStock,
        inStock: availableStock > 0,
        isAvailable: item.variant.isActive &&
          item.variant.product.isActive &&
          item.quantity <= availableStock,
        lineTotal: lineTotal.toFixed(4),
      };
    });

    const subtotal = items.reduce(
      (total, item) => total + Number(item.lineTotal),
      0,
    );

    return {
      id: cart.id,
      status: cart.status,
      items,
      itemCount: items.reduce(
        (total, item) => total + item.quantity,
        0,
      ),
      subtotal: subtotal.toFixed(4),
      currencyCode: items[0]?.variant.currencyCode ?? 'IRT',
      hasUnavailableItems: items.some((item) => !item.isAvailable),
      createdAt: cart.createdAt,
      updatedAt: cart.updatedAt,
    };
  }

  async getCart(userId: string) {
    const cart = await this.getActiveCart(userId);
    return this.formatCart(cart.id);
  }

  async addItem(userId: string, dto: AddCartItemDto) {
    await this.validateVariant(dto.variantId);
    const cart = await this.getActiveCart(userId);

    const existingItem = await this.prisma.cartItem.findUnique({
      where: {
        cartId_variantId: {
          cartId: cart.id,
          variantId: dto.variantId,
        },
      },
    });

    const newQuantity = (existingItem?.quantity ?? 0) + dto.quantity;
    const availableStock = await this.getAvailableStock(dto.variantId);

    if (newQuantity > availableStock) {
      throw new BadRequestException(
        `موجودی کافی نیست. موجودی قابل فروش: ${availableStock}`,
      );
    }

    if (existingItem) {
      await this.prisma.cartItem.update({
        where: {
          id: existingItem.id,
        },
        data: {
          quantity: newQuantity,
        },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          variantId: dto.variantId,
          quantity: dto.quantity,
        },
      });
    }

    return {
      message: 'محصول با موفقیت به سبد خرید اضافه شد.',
      cart: await this.formatCart(cart.id),
    };
  }

  async updateItem(
    userId: string,
    itemId: string,
    dto: UpdateCartItemDto,
  ) {
    const cart = await this.getActiveCart(userId);

    const item = await this.prisma.cartItem.findFirst({
      where: {
        id: itemId,
        cartId: cart.id,
      },
    });

    if (!item) {
      throw new NotFoundException('کالای موردنظر در سبد خرید نیست.');
    }

    await this.validateVariant(item.variantId);

    const availableStock = await this.getAvailableStock(item.variantId);

    if (dto.quantity > availableStock) {
      throw new BadRequestException(
        `موجودی کافی نیست. موجودی قابل فروش: ${availableStock}`,
      );
    }

    await this.prisma.cartItem.update({
      where: {
        id: item.id,
      },
      data: {
        quantity: dto.quantity,
      },
    });

    return {
      message: 'تعداد محصول با موفقیت تغییر کرد.',
      cart: await this.formatCart(cart.id),
    };
  }

  async removeItem(userId: string, itemId: string) {
    const cart = await this.getActiveCart(userId);

    const item = await this.prisma.cartItem.findFirst({
      where: {
        id: itemId,
        cartId: cart.id,
      },
    });

    if (!item) {
      throw new NotFoundException('کالای موردنظر در سبد خرید نیست.');
    }

    await this.prisma.cartItem.delete({
      where: {
        id: item.id,
      },
    });

    return {
      message: 'محصول از سبد خرید حذف شد.',
      cart: await this.formatCart(cart.id),
    };
  }

  async clearCart(userId: string) {
    const cart = await this.getActiveCart(userId);

    await this.prisma.cartItem.deleteMany({
      where: {
        cartId: cart.id,
      },
    });

    return {
      message: 'سبد خرید خالی شد.',
      cart: await this.formatCart(cart.id),
    };
  }
}