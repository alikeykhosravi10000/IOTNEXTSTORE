
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';

import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';
import { ListInventoryDto } from './dto/list-inventory.dto.js';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto.js';
import { TransferStockDto } from './dto/transfer-stock.dto.js';
import { UpdateReorderPointDto } from './dto/update-reorder-point.dto.js';
import { ListStockMovementsDto } from './dto/list-stock-movements.dto.js';

@Injectable()
export class WarehouseService {
  constructor(
    private readonly prisma: PrismaService,
  ) { }

  // =========================================
  // Product and Variant Search
  // =========================================

  async searchProductVariants(search?: string) {
    const term = (search ?? '').trim();

    if (term.length < 2) {
      return [];
    }

    if (term.length > 100) {
      throw new BadRequestException(
        'عبارت جست‌وجو نباید بیشتر از ۱۰۰ کاراکتر باشد',
      );
    }

    return this.prisma.productVariant.findMany({
      where: {
        isActive: true,
        product: {
          is: {
            isActive: true,
          },
        },
        OR: [
          {
            name: {
              contains: term,
            },
          },
          {
            sku: {
              contains: term,
            },
          },
          {
            barcode: {
              contains: term,
            },
          },
          {
            product: {
              is: {
                name: {
                  contains: term,
                },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        name: true,
        sku: true,
        barcode: true,
        price: true,
        product: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
      take: 30,
    });
  }

  // =========================================
  // Dashboard
  // =========================================

  async getDashboard() {
    const [
      warehouseCount,
      activeWarehouseCount,
      inventories,
      movementCount,
      recentMovements,
    ] = await Promise.all([
      this.prisma.warehouse.count(),

      this.prisma.warehouse.count({
        where: {
          isActive: true,
        },
      }),

      this.prisma.inventory.findMany({
        select: {
          quantityOnHand: true,
          quantityReserved: true,
          reorderPoint: true,
        },
      }),

      this.prisma.stockMovement.count(),

      this.prisma.stockMovement.findMany({
        take: 10,
        orderBy: {
          createdAt: 'desc',
        },
        include: {
          variant: {
            select: {
              id: true,
              name: true,
              sku: true,
              product: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          warehouse: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
        },
      }),
    ]);

    let totalQuantityOnHand = 0;
    let totalQuantityReserved = 0;
    let totalAvailable = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const item of inventories) {
      const available = Math.max(
        0,
        item.quantityOnHand - item.quantityReserved,
      );

      totalQuantityOnHand += item.quantityOnHand;
      totalQuantityReserved += item.quantityReserved;
      totalAvailable += available;

      if (available <= 0) {
        outOfStockCount++;
      } else if (
        item.reorderPoint > 0 &&
        available <= item.reorderPoint
      ) {
        lowStockCount++;
      }
    }

    return {
      warehouseCount,
      activeWarehouseCount,
      inventoryItemCount: inventories.length,

      totalQuantityOnHand,
      totalQuantityReserved,
      totalAvailable,

      lowStockCount,
      outOfStockCount,

      movementCount,
      recentMovements,
    };
  }

  // =========================================
  // Warehouses
  // =========================================

  async findWarehouses() {
    return this.prisma.warehouse.findMany({
      orderBy: [
        {
          isActive: 'desc',
        },
        {
          name: 'asc',
        },
      ],
      include: {
        _count: {
          select: {
            inventories: true,
          },
        },
      },
    });
  }

  async createWarehouse(dto: CreateWarehouseDto) {
    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();

    const existing = await this.prisma.warehouse.findUnique({
      where: {
        code,
      },
      select: {
        id: true,
      },
    });

    if (existing) {
      throw new ConflictException(
        'کد این انبار قبلاً ثبت شده است',
      );
    }

    try {
      return await this.prisma.warehouse.create({
        data: {
          code,
          name,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'کد این انبار قبلاً ثبت شده است',
        );
      }

      throw error;
    }
  }

  async findWarehouse(id: string) {
    const warehouse = await this.prisma.warehouse.findUnique({
      where: {
        id,
      },
      include: {
        _count: {
          select: {
            inventories: true,
            stockMovements: true,
          },
        },
      },
    });

    if (!warehouse) {
      throw new NotFoundException(
        'انبار موردنظر پیدا نشد',
      );
    }

    return warehouse;
  }

  async updateWarehouse(
    id: string,
    dto: UpdateWarehouseDto,
  ) {
    await this.findWarehouse(id);

    return this.prisma.warehouse.update({
      where: {
        id,
      },
      data: {
        ...(dto.name !== undefined
          ? {
            name: dto.name.trim(),
          }
          : {}),

        ...(dto.isActive !== undefined
          ? {
            isActive: dto.isActive,
          }
          : {}),
      },
    });
  }

  // =========================================
  // Inventory List
  // =========================================

  async findInventory(query: ListInventoryDto) {
    const page = Math.max(
      1,
      query.page || 1,
    );

    const limit = Math.min(
      100,
      Math.max(1, query.limit || 20),
    );

    const skip = (page - 1) * limit;
    const term = query.search?.trim();

    const where: Prisma.InventoryWhereInput = {
      ...(query.warehouseId
        ? {
          warehouseId: query.warehouseId,
        }
        : {}),

      ...(term
        ? {
          OR: [
            {
              variant: {
                is: {
                  name: {
                    contains: term,
                  },
                },
              },
            },
            {
              variant: {
                is: {
                  sku: {
                    contains: term,
                  },
                },
              },
            },
            {
              variant: {
                is: {
                  barcode: {
                    contains: term,
                  },
                },
              },
            },
            {
              variant: {
                is: {
                  product: {
                    is: {
                      name: {
                        contains: term,
                      },
                    },
                  },
                },
              },
            },
          ],
        }
        : {}),
    };

    const records = await this.prisma.inventory.findMany({
      where,
      orderBy: [
        {
          updatedAt: 'desc',
        },
        {
          id: 'asc',
        },
      ],
      include: {
        warehouse: {
          select: {
            id: true,
            name: true,
            code: true,
            isActive: true,
          },
        },
        variant: {
          select: {
            id: true,
            name: true,
            sku: true,
            barcode: true,
            price: true,
            isActive: true,
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    });

    const normalized = records.map((item) => {
      const quantityAvailable = Math.max(
        0,
        item.quantityOnHand - item.quantityReserved,
      );

      return {
        ...item,
        quantityAvailable,
      };
    });

    let filtered = normalized;

    if (query.outOfStock) {
      filtered = filtered.filter(
        (item) => item.quantityAvailable <= 0,
      );
    } else if (query.lowStock) {
      filtered = filtered.filter(
        (item) =>
          item.quantityAvailable > 0 &&
          item.reorderPoint > 0 &&
          item.quantityAvailable <= item.reorderPoint,
      );
    }

    const total = filtered.length;
    const totalPages = Math.ceil(total / limit);

    const data = filtered.slice(
      skip,
      skip + limit,
    );

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  // =========================================
  // Update Reorder Point
  // =========================================

  async updateReorderPoint(
    dto: UpdateReorderPointDto,
  ) {
    const inventory = await this.prisma.inventory.findUnique({
      where: {
        variantId_warehouseId: {
          variantId: dto.variantId,
          warehouseId: dto.warehouseId,
        },
      },
    });

    if (!inventory) {
      throw new NotFoundException(
        'رکورد موجودی این کالا در انبار پیدا نشد',
      );
    }

    return this.prisma.inventory.update({
      where: {
        variantId_warehouseId: {
          variantId: dto.variantId,
          warehouseId: dto.warehouseId,
        },
      },
      data: {
        reorderPoint: dto.reorderPoint,
      },
    });
  }

  // =========================================
  // Validation Helpers
  // =========================================

  private async validateWarehouse(
    tx: Prisma.TransactionClient,
    warehouseId: string,
  ) {
    const warehouse = await tx.warehouse.findUnique({
      where: {
        id: warehouseId,
      },
    });

    if (!warehouse) {
      throw new NotFoundException(
        'انبار موردنظر پیدا نشد',
      );
    }

    if (!warehouse.isActive) {
      throw new BadRequestException(
        'این انبار غیرفعال است',
      );
    }

    return warehouse;
  }

  private async validateVariant(
    tx: Prisma.TransactionClient,
    variantId: string,
  ) {
    const variant = await tx.productVariant.findUnique({
      where: {
        id: variantId,
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            isActive: true,
          },
        },
      },
    });

    if (!variant) {
      throw new NotFoundException(
        'تنوع محصول موردنظر پیدا نشد',
      );
    }

    if (!variant.isActive || !variant.product.isActive) {
      throw new BadRequestException(
        'این محصول یا تنوع آن غیرفعال است',
      );
    }

    return variant;
  }

  // =========================================
  // Stock In
  // =========================================

  async stockIn(
    dto: CreateStockMovementDto,
    user: AuthenticatedUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.validateWarehouse(
        tx,
        dto.warehouseId,
      );

      await this.validateVariant(
        tx,
        dto.variantId,
      );

      const inventory = await tx.inventory.upsert({
        where: {
          variantId_warehouseId: {
            variantId: dto.variantId,
            warehouseId: dto.warehouseId,
          },
        },
        create: {
          variantId: dto.variantId,
          warehouseId: dto.warehouseId,
          quantityOnHand: dto.quantity,
          quantityReserved: 0,
          reorderPoint: 0,
        },
        update: {
          quantityOnHand: {
            increment: dto.quantity,
          },
        },
      });

      const movement = await tx.stockMovement.create({
        data: {
          variantId: dto.variantId,
          warehouseId: dto.warehouseId,
          userId: user.id,
          movementType: 'IN',
          quantityDelta: dto.quantity,
          reason: dto.reason,
          referenceType: dto.referenceType,
          referenceId: dto.referenceId,
        },
      });

      return {
        message: 'ورود موجودی با موفقیت ثبت شد',
        inventory: {
          ...inventory,
          quantityAvailable: Math.max(
            0,
            inventory.quantityOnHand -
            inventory.quantityReserved,
          ),
        },
        movement,
      };
    });
  }

  // =========================================
  // Stock Out
  // =========================================


  async stockOut(
    dto: CreateStockMovementDto,
    user: AuthenticatedUser,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.validateWarehouse(
          tx,
          dto.warehouseId,
        );

        await this.validateVariant(
          tx,
          dto.variantId,
        );

        const inventory = await tx.inventory.findUnique({
          where: {
            variantId_warehouseId: {
              variantId: dto.variantId,
              warehouseId: dto.warehouseId,
            },
          },
        });

        if (!inventory) {
          throw new BadRequestException(
            'برای این کالا در انبار موجودی ثبت نشده است',
          );
        }

        const availableQuantity =
          inventory.quantityOnHand -
          inventory.quantityReserved;

        if (availableQuantity < dto.quantity) {
          throw new BadRequestException(
            `موجودی قابل برداشت کافی نیست. موجودی قابل برداشت: ${Math.max(0, availableQuantity)}`,
          );
        }

        const inventoryUpdate = await tx.inventory.updateMany({
          where: {
            variantId: dto.variantId,
            warehouseId: dto.warehouseId,
            quantityReserved: inventory.quantityReserved,
            quantityOnHand: {
              gte:
                inventory.quantityReserved +
                dto.quantity,
            },
          },
          data: {
            quantityOnHand: {
              decrement: dto.quantity,
            },
          },
        });

        if (inventoryUpdate.count !== 1) {
          throw new ConflictException(
            'موجودی انبار هم‌زمان تغییر کرده است؛ لطفاً دوباره تلاش کنید',
          );
        }

        const updatedInventory =
          await tx.inventory.findUniqueOrThrow({
            where: {
              variantId_warehouseId: {
                variantId: dto.variantId,
                warehouseId: dto.warehouseId,
              },
            },
          });

        const movement = await tx.stockMovement.create({
          data: {
            variantId: dto.variantId,
            warehouseId: dto.warehouseId,
            userId: user.id,
            movementType: 'OUT',
            quantityDelta: -dto.quantity,
            reason: dto.reason,
            referenceType: dto.referenceType,
            referenceId: dto.referenceId,
          },
        });

        return {
          message: 'خروج موجودی با موفقیت ثبت شد',
          inventory: {
            ...updatedInventory,
            quantityAvailable: Math.max(
              0,
              updatedInventory.quantityOnHand -
              updatedInventory.quantityReserved,
            ),
          },
          movement,
        };
      },
      {
        isolationLevel: 'Serializable',
      },
    );
  }

  // =========================================
  // Transfer Stock
  // =========================================


  async transferStock(
    dto: TransferStockDto,
    user: AuthenticatedUser,
  ) {
    if (
      dto.sourceWarehouseId ===
      dto.destinationWarehouseId
    ) {
      throw new BadRequestException(
        'انبار مبدأ و مقصد نمی‌توانند یکسان باشند',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        await this.validateWarehouse(
          tx,
          dto.sourceWarehouseId,
        );

        await this.validateWarehouse(
          tx,
          dto.destinationWarehouseId,
        );

        await this.validateVariant(
          tx,
          dto.variantId,
        );

        const sourceInventory = await tx.inventory.findUnique({
          where: {
            variantId_warehouseId: {
              variantId: dto.variantId,
              warehouseId: dto.sourceWarehouseId,
            },
          },
        });

        if (!sourceInventory) {
          throw new BadRequestException(
            'موجودی کالا در انبار مبدأ پیدا نشد',
          );
        }

        const availableQuantity =
          sourceInventory.quantityOnHand -
          sourceInventory.quantityReserved;

        if (availableQuantity < dto.quantity) {
          throw new BadRequestException(
            'موجودی قابل انتقال در انبار مبدأ کافی نیست',
          );
        }

        const sourceUpdate = await tx.inventory.updateMany({
          where: {
            variantId: dto.variantId,
            warehouseId: dto.sourceWarehouseId,
            quantityReserved: sourceInventory.quantityReserved,
            quantityOnHand: {
              gte:
                sourceInventory.quantityReserved +
                dto.quantity,
            },
          },
          data: {
            quantityOnHand: {
              decrement: dto.quantity,
            },
          },
        });

        if (sourceUpdate.count !== 1) {
          throw new ConflictException(
            'موجودی انبار مبدأ هم‌زمان تغییر کرده است؛ لطفاً دوباره تلاش کنید',
          );
        }

        const updatedSource =
          await tx.inventory.findUniqueOrThrow({
            where: {
              variantId_warehouseId: {
                variantId: dto.variantId,
                warehouseId: dto.sourceWarehouseId,
              },
            },
          });

        const updatedDestination = await tx.inventory.upsert({
          where: {
            variantId_warehouseId: {
              variantId: dto.variantId,
              warehouseId: dto.destinationWarehouseId,
            },
          },
          create: {
            variantId: dto.variantId,
            warehouseId: dto.destinationWarehouseId,
            quantityOnHand: dto.quantity,
            quantityReserved: 0,
            reorderPoint: 0,
          },
          update: {
            quantityOnHand: {
              increment: dto.quantity,
            },
          },
        });

        const movements = await Promise.all([
          tx.stockMovement.create({
            data: {
              variantId: dto.variantId,
              warehouseId: dto.sourceWarehouseId,
              userId: user.id,
              movementType: 'TRANSFER_OUT',
              quantityDelta: -dto.quantity,
              reason: dto.reason,
            },
          }),

          tx.stockMovement.create({
            data: {
              variantId: dto.variantId,
              warehouseId: dto.destinationWarehouseId,
              userId: user.id,
              movementType: 'TRANSFER_IN',
              quantityDelta: dto.quantity,
              reason: dto.reason,
            },
          }),
        ]);

        return {
          message: 'انتقال موجودی با موفقیت ثبت شد',

          sourceInventory: {
            ...updatedSource,
            quantityAvailable: Math.max(
              0,
              updatedSource.quantityOnHand -
              updatedSource.quantityReserved,
            ),
          },

          destinationInventory: {
            ...updatedDestination,
            quantityAvailable: Math.max(
              0,
              updatedDestination.quantityOnHand -
              updatedDestination.quantityReserved,
            ),
          },

          movements,
        };
      },
      {
        isolationLevel: 'Serializable',
      },
    );
  }


  // =========================================
  // Stock Movement History
  // =========================================

  async findMovements(
    query: ListStockMovementsDto,
  ) {
    const page = Math.max(
      1,
      query.page || 1,
    );

    const limit = Math.min(
      100,
      Math.max(1, query.limit || 20),
    );

    const skip = (page - 1) * limit;

    const where: Prisma.StockMovementWhereInput = {
      ...(query.warehouseId
        ? {
          warehouseId: query.warehouseId,
        }
        : {}),

      ...(query.variantId
        ? {
          variantId: query.variantId,
        }
        : {}),

      ...(query.movementType
        ? {
          movementType: query.movementType,
        }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          createdAt: 'desc',
        },
        include: {
          variant: {
            select: {
              id: true,
              name: true,
              sku: true,
              barcode: true,
              product: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          warehouse: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      }),

      this.prisma.stockMovement.count({
        where,
      }),
    ]);

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}