
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import { PrismaService } from '../prisma/prisma.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { serializableTransaction } from '../prisma/transaction-retry.js';
import {
  heldReservations,
  releaseAndCancel,
} from './order-lifecycle.js';

import { ListOrdersDto } from './dto/list-orders.dto.js';
import { CreateOrderDto } from './dto/create-order.dto.js';

const DECIMAL_SCALE = 10000n;

function decimalToUnits(value: { toString(): string }): bigint {
  const raw = value.toString();
  const match = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(raw);

  if (!match) {
    throw new BadRequestException('قیمت کالا معتبر نیست');
  }

  const sign = match[1] === '-' ? -1n : 1n;
  const integerPart = BigInt(match[2]);
  const fractionPart = BigInt((match[3] ?? '').padEnd(4, '0') || '0');

  return sign * (integerPart * DECIMAL_SCALE + fractionPart);
}

function unitsToDecimal(value: bigint): string {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;

  const integerPart = absolute / DECIMAL_SCALE;
  const fractionPart = (absolute % DECIMAL_SCALE)
    .toString()
    .padStart(4, '0');

  return `${sign}${integerPart}.${fractionPart}`;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentsService: PaymentsService,
  ) {}

  // ==========================================
  // CUSTOMER: CREATE ORDER FROM ACTIVE CART
  // ==========================================

  async createFromCart(userId: string, dto: CreateOrderDto) {
    // A conflict repeats the whole transaction; payment comes after it
    const order = await serializableTransaction(
      this.prisma,
      async (tx) => {
        // 1. Resolve shipping address

        let shippingAddress: {
          recipient: string;
          phone: string;
          province: string;
          city: string;
          postalCode: string | null;
          addressLine: string;
        };

        if (dto.addressId) {
          const address = await tx.address.findFirst({
            where: {
              id: dto.addressId,
              userId,
            },
            select: {
              recipient: true,
              phone: true,
              province: true,
              city: true,
              postalCode: true,
              addressLine: true,
            },
          });

          if (!address) {
            throw new NotFoundException('آدرس انتخابشده پیدا نشد');
          }

          shippingAddress = address;
        } else {
          const recipient = dto.recipient?.trim();
          const phone = dto.phone?.trim();
          const province = dto.province?.trim();
          const city = dto.city?.trim();
          const addressLine = dto.addressLine?.trim();

          if (
            !recipient ||
            !phone ||
            !province ||
            !city ||
            !addressLine
          ) {
            throw new BadRequestException(
              'اطلاعات گیرنده و نشانی ارسال کامل نیست',
            );
          }

          shippingAddress = {
            recipient,
            phone,
            province,
            city,
            postalCode: dto.postalCode?.trim() || null,
            addressLine,
          };
        }

        // 2. Find active cart

        const cart = await tx.cart.findFirst({
          where: {
            userId,
            status: 'ACTIVE',
          },
          orderBy: {
            updatedAt: 'desc',
          },
          select: {
            id: true,
          },
        });

        if (!cart) {
          throw new BadRequestException(
            'سبد خرید فعالی برای ثبت سفارش وجود ندارد',
          );
        }

        // 3. Claim cart

        const claimedCart = await tx.cart.updateMany({
          where: {
            id: cart.id,
            userId,
            status: 'ACTIVE',
          },
          data: {
            status: 'CHECKOUT_PENDING',
          },
        });

        if (claimedCart.count !== 1) {
          throw new BadRequestException(
            'سبد خرید در حال پردازش است لطفا دوباره تلاش کنید',
          );
        }

        // 4. Read cart

        const fullCart = await tx.cart.findUnique({
          where: {
            id: cart.id,
          },
          select: {
            id: true,
            items: {
              orderBy: {
                createdAt: 'asc',
              },
              select: {
                id: true,
                variantId: true,
                quantity: true,
                variant: {
                  select: {
                    id: true,
                    sku: true,
                    name: true,
                    price: true,
                    currencyCode: true,
                    isActive: true,
                    product: {
                      select: {
                        name: true,
                        isActive: true,
                      },
                    },
                  },
                },
              },
            },
          },
        });

        if (!fullCart || fullCart.items.length === 0) {
          throw new BadRequestException('سبد خرید خالی است');
        }

        // 5. Validate items and calculate totals

        let currencyCode: string | null = null;
        let subtotalUnits = 0n;

        const orderItems: Array<{
          variantId: string;
          productName: string;
          variantName: string;
          sku: string;
          unitPrice: string;
          quantity: number;
          lineTotal: string;
        }> = [];

        for (const item of fullCart.items) {
          const variant = item.variant;

          if (
            !Number.isInteger(item.quantity) ||
            item.quantity <= 0
          ) {
            throw new BadRequestException(
              'تعداد یکی از کالاهای سبد خرید معتبر نیست',
            );
          }

          if (!variant.isActive || !variant.product.isActive) {
            throw new BadRequestException(
              `کالای ${variant.name} دیگر فعال نیست`,
            );
          }

          if (
            currencyCode !== null &&
            currencyCode !== variant.currencyCode
          ) {
            throw new BadRequestException(
              'واحد پول کالاهای سبد خرید یکسان نیست',
            );
          }

          currencyCode = variant.currencyCode;

          const unitPriceUnits = decimalToUnits(variant.price);

          if (unitPriceUnits <= 0n) {
            throw new BadRequestException(
              `قیمت کالای ${variant.name} معتبر نیست`,
            );
          }

          const lineTotalUnits =
            unitPriceUnits * BigInt(item.quantity);

          subtotalUnits += lineTotalUnits;

          orderItems.push({
            variantId: variant.id,
            productName: variant.product.name,
            variantName: variant.name,
            sku: variant.sku,
            unitPrice: unitsToDecimal(unitPriceUnits),
            quantity: item.quantity,
            lineTotal: unitsToDecimal(lineTotalUnits),
          });
        }

        if (!currencyCode || subtotalUnits <= 0n) {
          throw new BadRequestException('مبلغ سفارش معتبر نیست');
        }

        // 6. Check availability. Nothing is held for the order: stock is
        // taken when the payment succeeds, so this is only an early answer.

        for (const item of fullCart.items) {
          const inventories = await tx.inventory.findMany({
            where: {
              variantId: item.variantId,
              warehouse: {
                isActive: true,
              },
            },
            select: {
              quantityOnHand: true,
              quantityReserved: true,
            },
          });

          const available = inventories.reduce(
            (sum, inventory) =>
              sum +
              Math.max(
                0,
                inventory.quantityOnHand - inventory.quantityReserved,
              ),
            0,
          );

          if (available < item.quantity) {
            throw new BadRequestException(
              `موجودی کالای ${item.variant.name} کافی نیست`,
            );
          }
        }

        // 7. Create order and order items

        const subtotal = unitsToDecimal(subtotalUnits);

        const order = await tx.order.create({
          data: {
            orderNumber: `ORD-${randomUUID()}`,
            userId,
            status: 'PENDING',
            currencyCode,
            subtotal,
            discountTotal: '0.0000',
            shippingTotal: '0.0000',
            grandTotal: subtotal,

            recipient: shippingAddress.recipient,
            phone: shippingAddress.phone,
            province: shippingAddress.province,
            city: shippingAddress.city,
            postalCode: shippingAddress.postalCode,
            addressLine: shippingAddress.addressLine,

            customerNote: dto.customerNote?.trim() || null,

            items: {
              create: orderItems,
            },
          },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            currencyCode: true,
            subtotal: true,
            grandTotal: true,
            recipient: true,
            phone: true,
            province: true,
            city: true,
            postalCode: true,
            addressLine: true,
            createdAt: true,
            items: {
              select: {
                id: true,
                variantId: true,
                productName: true,
                variantName: true,
                sku: true,
                unitPrice: true,
                quantity: true,
                lineTotal: true,
              },
            },
          },
        });

        // 8. Convert cart and remove items

        const convertedCart = await tx.cart.updateMany({
          where: {
            id: cart.id,
            userId,
            status: 'CHECKOUT_PENDING',
          },
          data: {
            status: 'CONVERTED',
          },
        });

        if (convertedCart.count !== 1) {
          throw new BadRequestException(
            'تکمیل فرایند سبد خرید با خطا مواجه شد',
          );
        }

        await tx.cartItem.deleteMany({
          where: {
            cartId: cart.id,
          },
        });

        return order;
      },
    );

    // 10. Initialize payment AFTER order transaction commits

    try {
      const payment = await this.paymentsService.initializeForOrder(
        order.id,
        userId,
      );

      return {
        ...order,
        payment,
      };
    } catch {
      return {
        ...order,
        payment: {
          paymentId: null,
          paymentUrl: null,
          status: 'FAILED',
          retryable: true,
        },
      };
    }
  }

  // ==========================================
  // CUSTOMER: CANCEL MY ORDER
  // ==========================================

  async cancelMyOrder(userId: string, orderId: string) {
    return serializableTransaction(
      this.prisma,
      async (tx) => {
        const order = await tx.order.findFirst({
          where: {
            id: orderId,
            userId,
          },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            items: {
              select: {
                id: true,
                quantity: true,
                reservations: {
                  select: {
                    id: true,
                    inventoryId: true,
                    quantity: true,
                    status: true,
                  },
                },
              },
            },
            payments: {
              select: {
                status: true,
                paidAt: true,
              },
            },
          },
        });

        if (!order) {
          throw new NotFoundException(
            'سفارش مورد نظر پیدا نشد',
          );
        }

        if (order.status !== 'PENDING') {
          throw new BadRequestException(
            'فقط سفارشهای در انتظار پرداخت قابل لغو هستند',
          );
        }

        const hasSuccessfulPayment = order.payments.some(
          (payment) =>
            payment.status === 'PAID' ||
            payment.paidAt !== null,
        );

        if (hasSuccessfulPayment) {
          throw new BadRequestException(
            'این سفارش پرداخت شده است و امکان لغو مستقیم آن وجود ندارد',
          );
        }

        if (order.items.length === 0) {
          throw new BadRequestException(
            'سفارش فاقد اقلام معتبر است',
          );
        }

        // Verify all reservation records before changing anything.

        const reservationsToRelease = heldReservations(
          order.items,
        );

        if (!reservationsToRelease) {
          throw new BadRequestException(
            'اطلاعات رزرو موجودی این سفارش کامل نیست برای جلوگیری از تغییر اشتباه موجودی لغو سفارش انجام نشد',
          );
        }

        // Release each reservation exactly once, then cancel the order.

        await releaseAndCancel(tx, order.id, reservationsToRelease);

        return {
          message:
            reservationsToRelease.length > 0
              ? 'سفارش با موفقیت لغو شد و موجودی رزروشده آزاد گردید'
              : 'سفارش با موفقیت لغو شد',
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: 'CANCELLED',
        };
      },
    );
  }

  // ==========================================
  // CUSTOMER: LIST MY ORDERS
  // ==========================================

  async findMyOrders(userId: string) {
    const orders = await this.prisma.order.findMany({
      where: {
        userId,
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 50,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        currencyCode: true,
        subtotal: true,
        discountTotal: true,
        shippingTotal: true,
        grandTotal: true,
        recipient: true,
        city: true,
        createdAt: true,
        _count: {
          select: {
            items: true,
          },
        },
      },
    });

    return {
      items: orders,
      total: orders.length,
    };
  }

  // ==========================================
  // CUSTOMER: GET MY ORDER DETAILS
  // ==========================================

  async findMyOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        userId,
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        currencyCode: true,
        subtotal: true,
        discountTotal: true,
        shippingTotal: true,
        grandTotal: true,

        recipient: true,
        phone: true,
        province: true,
        city: true,
        postalCode: true,
        addressLine: true,
        customerNote: true,

        createdAt: true,
        updatedAt: true,

        items: {
          orderBy: {
            id: 'asc',
          },
          select: {
            id: true,
            variantId: true,
            productName: true,
            variantName: true,
            sku: true,
            unitPrice: true,
            quantity: true,
            lineTotal: true,
          },
        },

        payments: {
          orderBy: {
            createdAt: 'desc',
          },
          select: {
            id: true,
            provider: true,
            amount: true,
            currencyCode: true,
            status: true,
            paidAt: true,
            createdAt: true,
          },
        },

        shipments: {
          orderBy: {
            createdAt: 'desc',
          },
          select: {
            id: true,
            carrier: true,
            trackingCode: true,
            status: true,
            shippedAt: true,
            deliveredAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(
        'سفارش مورد نظر پیدا نشد',
      );
    }

    return order;
  }

  // ==========================================
  // ADMIN: LIST ALL ORDERS
  // ==========================================

  async findAll(query: ListOrdersDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const search = query.search?.trim();

    const where = {
      ...(query.status
        ? {
            status: query.status,
          }
        : {}),

      ...(search
        ? {
            OR: [
              { orderNumber: { contains: search } },
              { recipient: { contains: search } },
              { phone: { contains: search } },
              { city: { contains: search } },
            ],
          }
        : {}),
    };

    const sortBy = query.sortBy ?? 'createdAt';
    const sortOrder = query.sortOrder ?? 'desc';

    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        select: {
          id: true,
          orderNumber: true,
          userId: true,
          status: true,
          currencyCode: true,
          subtotal: true,
          discountTotal: true,
          shippingTotal: true,
          grandTotal: true,
          recipient: true,
          phone: true,
          province: true,
          city: true,
          createdAt: true,
          updatedAt: true,

          _count: {
            select: {
              items: true,
              payments: true,
              shipments: true,
            },
          },
        },
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),

      this.prisma.order.count({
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

  // ==========================================
  // ADMIN: GET ORDER DETAILS
  // ==========================================

  async findOne(id: string) {
    const order = await this.prisma.order.findUnique({
      where: {
        id,
      },

      select: {
        id: true,
        orderNumber: true,
        userId: true,
        status: true,

        currencyCode: true,
        subtotal: true,
        discountTotal: true,
        shippingTotal: true,
        grandTotal: true,

        recipient: true,
        phone: true,
        province: true,
        city: true,
        postalCode: true,
        addressLine: true,
        customerNote: true,

        createdAt: true,
        updatedAt: true,

        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
          },
        },

        items: {
          orderBy: {
            id: 'asc',
          },
          select: {
            id: true,
            variantId: true,
            productName: true,
            variantName: true,
            sku: true,
            unitPrice: true,
            quantity: true,
            lineTotal: true,
          },
        },

        payments: {
          orderBy: {
            createdAt: 'desc',
          },
          select: {
            id: true,
            provider: true,
            amount: true,
            currencyCode: true,
            status: true,
            providerTransactionId: true,
            paidAt: true,
            createdAt: true,
          },
        },

        shipments: {
          orderBy: {
            createdAt: 'desc',
          },
          select: {
            id: true,
            carrier: true,
            trackingCode: true,
            status: true,
            shippedAt: true,
            deliveredAt: true,
            createdAt: true,
          },
        },

        couponRedemption: {
          select: {
            discountAmount: true,
            createdAt: true,
            coupon: {
              select: {
                code: true,
                discountType: true,
                discountValue: true,
              },
            },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(
        'سفارش مورد نظر پیدا نشد',
      );
    }

    return order;
  }
}