
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';

const MAX_CART_ATTEMPTS = 3;

const hasErrorCode = (error: unknown, code: string): boolean =>
  (error as { code?: unknown } | null)?.code === code;

@Injectable()
export class CartsService {
  constructor(private readonly prisma: PrismaService) {}

  private async getActiveCart(userId: string) {
    for (let attempt = 1; ; attempt += 1) {
      const cart = await this.prisma.cart.findFirst({
        where: {
          userId,
          status: 'ACTIVE',
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      if (cart) {
        return cart;
      }

      try {
        return await this.prisma.cart.create({
          data: {
            userId,
            status: 'ACTIVE',
          },
        });
      } catch (error) {
        // UX_Cart_OneActivePerUser: a parallel request created it first,
        // so read that one.
        if (!hasErrorCode(error, 'P2002') || attempt >= MAX_CART_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  // Runs a change to the active cart while holding a lock on its row, so that
  // changes to one cart happen one after another, across all API instances.
  private async withLockedActiveCart(
    userId: string,
    work: (tx: Prisma.TransactionClient, cartId: string) => Promise<void>,
  ): Promise<string> {
    for (let attempt = 1; attempt <= MAX_CART_ATTEMPTS; attempt += 1) {
      const cart = await this.getActiveCart(userId);

      try {
        const applied = await this.prisma.$transaction(
          async (tx) => {
            // This write keeps the row locked until commit. It matches
            // nothing when checkout has claimed the cart in the meantime.
            const locked = await tx.cart.updateMany({
              where: {
                id: cart.id,
                userId,
                status: 'ACTIVE',
              },
              data: {
                updatedAt: new Date(),
              },
            });

            if (locked.count !== 1) {
              return false;
            }

            await work(tx, cart.id);
            return true;
          },
          {
            maxWait: 10_000,
            timeout: 10_000,
            // Explicit, because reads must see what the previous lock
            // holder committed.
            isolationLevel: 'ReadCommitted',
          },
        );

        if (applied) {
          return cart.id;
        }
      } catch (error) {
        // Deadlock victim (for example against checkout): safe to repeat
        if (!hasErrorCode(error, 'P2034')) {
          throw error;
        }
      }
    }

    throw new ConflictException(
      'سبد خرید هم‌زمان در حال تغییر است؛ دوباره تلاش کنید.',
    );
  }

  private async getAvailableStock(
    variantId: string,
    db: Prisma.TransactionClient,
  ): Promise<number> {
    const inventories = await db.inventory.findMany({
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

  private async validateVariant(
    variantId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const variant = await db.productVariant.findFirst({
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

    const cartId = await this.withLockedActiveCart(
      userId,
      async (tx, lockedCartId) => {
        const existingItem = await tx.cartItem.findUnique({
          where: {
            cartId_variantId: {
              cartId: lockedCartId,
              variantId: dto.variantId,
            },
          },
        });

        const newQuantity = (existingItem?.quantity ?? 0) + dto.quantity;
        const availableStock = await this.getAvailableStock(
          dto.variantId,
          tx,
        );

        if (newQuantity > availableStock) {
          throw new BadRequestException(
            `موجودی کافی نیست. موجودی قابل فروش: ${availableStock}`,
          );
        }

        if (existingItem) {
          await tx.cartItem.update({
            where: {
              id: existingItem.id,
            },
            data: {
              quantity: newQuantity,
            },
          });
        } else {
          await tx.cartItem.create({
            data: {
              cartId: lockedCartId,
              variantId: dto.variantId,
              quantity: dto.quantity,
            },
          });
        }
      },
    );

    return {
      message: 'محصول با موفقیت به سبد خرید اضافه شد.',
      cart: await this.formatCart(cartId),
    };
  }

  async updateItem(
    userId: string,
    itemId: string,
    dto: UpdateCartItemDto,
  ) {
    const cartId = await this.withLockedActiveCart(
      userId,
      async (tx, lockedCartId) => {
        const item = await tx.cartItem.findFirst({
          where: {
            id: itemId,
            cartId: lockedCartId,
          },
        });

        if (!item) {
          throw new NotFoundException('کالای موردنظر در سبد خرید نیست.');
        }

        await this.validateVariant(item.variantId, tx);

        const availableStock = await this.getAvailableStock(
          item.variantId,
          tx,
        );

        if (dto.quantity > availableStock) {
          throw new BadRequestException(
            `موجودی کافی نیست. موجودی قابل فروش: ${availableStock}`,
          );
        }

        await tx.cartItem.update({
          where: {
            id: item.id,
          },
          data: {
            quantity: dto.quantity,
          },
        });
      },
    );

    return {
      message: 'تعداد محصول با موفقیت تغییر کرد.',
      cart: await this.formatCart(cartId),
    };
  }

  async removeItem(userId: string, itemId: string) {
    const cartId = await this.withLockedActiveCart(
      userId,
      async (tx, lockedCartId) => {
        const item = await tx.cartItem.findFirst({
          where: {
            id: itemId,
            cartId: lockedCartId,
          },
        });

        if (!item) {
          throw new NotFoundException('کالای موردنظر در سبد خرید نیست.');
        }

        await tx.cartItem.delete({
          where: {
            id: item.id,
          },
        });
      },
    );

    return {
      message: 'محصول از سبد خرید حذف شد.',
      cart: await this.formatCart(cartId),
    };
  }

  async clearCart(userId: string) {
    const cartId = await this.withLockedActiveCart(
      userId,
      async (tx, lockedCartId) => {
        await tx.cartItem.deleteMany({
          where: {
            cartId: lockedCartId,
          },
        });
      },
    );

    return {
      message: 'سبد خرید خالی شد.',
      cart: await this.formatCart(cartId),
    };
  }
}