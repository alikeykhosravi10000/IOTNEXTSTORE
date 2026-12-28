import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { hash } from 'bcryptjs';

import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

import type { CreateAdminUserDto } from './dto/create-admin-user.dto.js';
import type { UpdateAdminUserDto } from './dto/update-admin-user.dto.js';
import type { UpdateAdminRolesDto } from './dto/update-admin-roles.dto.js';
import type { UpdateAdminStatusDto } from './dto/update-admin-status.dto.js';
import type { ListAdminUsersDto } from './dto/list-admin-users.dto.js';
import type { ResetAdminPasswordDto } from './dto/reset-admin-password.dto.js';

const ADMIN_ROLE_CODES = [
  'SUPER_ADMIN',
  'PRODUCT_MANAGER',
  'ORDER_MANAGER',
  'WAREHOUSE_MANAGER',
] as const;

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
  ) { }

  private validateAdminRoleCodes(roleCodes: string[]) {
    const uniqueRoles = [...new Set(roleCodes)];

    if (
      uniqueRoles.length !== roleCodes.length ||
      uniqueRoles.length === 0 ||
      uniqueRoles.some(
        (code) =>
          !(ADMIN_ROLE_CODES as readonly string[]).includes(code),
      )
    ) {
      throw new ConflictException(
        'نقش انتخاب‌شده معتبر نیست',
      );
    }
  }

  async list(query: ListAdminUsersDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();

    const where = {
      userRoles: {
        some: {
          role: {
            code: {
              in: [...ADMIN_ROLE_CODES],
            },
          },
        },
      },
      ...(search
        ? {
          OR: [
            { email: { contains: search } },
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { phone: { contains: search } },
          ],
        }
        : {}),
    };

    const [total, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),

      this.prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          userRoles: {
            select: {
              role: {
                select: {
                  code: true,
                  name: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      data: users.map((user) => ({
        ...user,
        roles: user.userRoles.map((item) => item.role),
        userRoles: undefined,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getRoles() {
    return this.prisma.role.findMany({
      where: {
        code: {
          in: [...ADMIN_ROLE_CODES],
        },
      },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
      },
      orderBy: {
        code: 'asc',
      },
    });
  }

  async create(dto: CreateAdminUserDto) {
    this.validateAdminRoleCodes(dto.roles);

    const email = dto.email.trim().toLowerCase();
    const passwordHash = await hash(dto.password, 12);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.user.findUnique({
          where: { email },
          select: { id: true },
        });

        if (existing) {
          throw new ConflictException(
            'این ایمیل قبلاً ثبت شده است',
          );
        }

        const roles = await tx.role.findMany({
          where: {
            code: {
              in: dto.roles,
            },
          },
          select: {
            id: true,
            code: true,
          },
        });

        if (
          roles.length !== dto.roles.length ||
          roles.length === 0
        ) {
          throw new ConflictException(
            'نقش انتخاب‌شده معتبر نیست',
          );
        }

        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            firstName: dto.firstName?.trim() || null,
            lastName: dto.lastName?.trim() || null,
            phone: dto.phone?.trim() || null,
            userRoles: {
              create: roles.map((role) => ({
                role: {
                  connect: {
                    id: role.id,
                  },
                },
              })),
            },
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            isActive: true,
            createdAt: true,
          },
        });

        return {
          ...user,
          roles: roles.map((role) => role.code),
        };
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }

      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'این ایمیل قبلاً ثبت شده است',
        );
      }

      throw error;
    }
  }

  async update(id: string, dto: UpdateAdminUserDto) {
    await this.ensureAdminExists(id);

    const emailChanged = dto.email !== undefined;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const user = await tx.user.update({
            where: { id },
            data: {
              ...(dto.email !== undefined
                ? {
                  email: dto.email.trim().toLowerCase(),
                }
                : {}),

              ...(dto.firstName !== undefined
                ? {
                  firstName: dto.firstName.trim() || null,
                }
                : {}),

              ...(dto.lastName !== undefined
                ? {
                  lastName: dto.lastName.trim() || null,
                }
                : {}),

              ...(dto.phone !== undefined
                ? {
                  phone: dto.phone.trim() || null,
                }
                : {}),
            },
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              phone: true,
              isActive: true,
              updatedAt: true,
            },
          });

          if (emailChanged) {
            await tx.refreshToken.updateMany({
              where: {
                userId: id,
                revokedAt: null,
              },
              data: {
                revokedAt: new Date(),
              },
            });
          }

          return user;
        },
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'این ایمیل قبلاً ثبت شده است',
        );
      }

      throw error;
    }
  }

  async updateRoles(
    id: string,
    dto: UpdateAdminRolesDto,
    actor: AuthenticatedUser,
  ) {
    this.validateAdminRoleCodes(dto.roles);

    if (
      id === actor.id &&
      !dto.roles.includes('SUPER_ADMIN')
    ) {
      throw new ForbiddenException(
        'نمی‌توانید دسترسی مدیر اصلی حساب خود را حذف کنید',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({
          where: { id },
          include: {
            userRoles: {
              include: {
                role: true,
              },
            },
          },
        });

        if (!target) {
          throw new NotFoundException(
            'مدیر موردنظر پیدا نشد',
          );
        }

        const roles = await tx.role.findMany({
          where: {
            code: {
              in: dto.roles,
            },
          },
          select: {
            id: true,
            code: true,
          },
        });

        if (roles.length !== dto.roles.length) {
          throw new ConflictException(
            'نقش انتخاب‌شده معتبر نیست',
          );
        }

        const hadSuperAdmin = target.userRoles.some(
          (item) => item.role.code === 'SUPER_ADMIN',
        );

        if (
          hadSuperAdmin &&
          target.isActive &&
          !dto.roles.includes('SUPER_ADMIN')
        ) {
          await this.ensureAnotherSuperAdmin(tx, id);
        }

        await tx.userRole.deleteMany({
          where: {
            userId: id,
            role: {
              code: {
                in: [...ADMIN_ROLE_CODES],
              },
            },
          },
        });

        await tx.userRole.createMany({
          data: roles.map((role) => ({
            userId: id,
            roleId: role.id,
          })),
        });

        await tx.refreshToken.updateMany({
          where: {
            userId: id,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
          },
        });

        return {
          id,
          roles: roles.map((role) => role.code),
          sessionsRevoked: true,
        };
      },
      {
        isolationLevel: 'Serializable',
      },
    );
  }

  async updateStatus(
    id: string,
    dto: UpdateAdminStatusDto,
    actor: AuthenticatedUser,
  ) {
    if (id === actor.id && !dto.isActive) {
      throw new ForbiddenException(
        'نمی‌توانید حساب خودتان را غیرفعال کنید',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({
          where: { id },
          include: {
            userRoles: {
              include: {
                role: true,
              },
            },
          },
        });

        if (!target) {
          throw new NotFoundException(
            'مدیر موردنظر پیدا نشد',
          );
        }

        const isSuperAdmin = target.userRoles.some(
          (item) => item.role.code === 'SUPER_ADMIN',
        );

        if (
          isSuperAdmin &&
          target.isActive &&
          !dto.isActive
        ) {
          await this.ensureAnotherSuperAdmin(tx, id);
        }

        const user = await tx.user.update({
          where: { id },
          data: {
            isActive: dto.isActive,
          },
          select: {
            id: true,
            email: true,
            isActive: true,
          },
        });

        if (!dto.isActive) {
          await tx.refreshToken.updateMany({
            where: {
              userId: id,
              revokedAt: null,
            },
            data: {
              revokedAt: new Date(),
            },
          });
        }

        return user;
      },
      {
        isolationLevel: 'Serializable',
      },
    );
  }

  async revokeSessions(id: string) {
    await this.ensureAdminExists(id);

    const result = await this.prisma.refreshToken.updateMany({
      where: {
        userId: id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return {
      success: true,
      revokedSessions: result.count,
    };
  }

  async resetPassword(
    id: string,
    dto: ResetAdminPasswordDto,
  ) {
    const passwordHash = await hash(dto.password, 12);

    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: {
          id,
          userRoles: {
            some: {
              role: {
                code: {
                  in: [...ADMIN_ROLE_CODES],
                },
              },
            },
          },
        },
        select: {
          id: true,
        },
      });

      if (!target) {
        throw new NotFoundException(
          'مدیر موردنظر پیدا نشد',
        );
      }

      await tx.user.update({
        where: { id },
        data: {
          passwordHash,
        },
      });

      const revoked = await tx.refreshToken.updateMany({
        where: {
          userId: id,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      return {
        id,
        success: true,
        passwordReset: true,
        sessionsRevoked: revoked.count,
      };
    });
  }

  async removeAdminAccess(
    id: string,
    actor: AuthenticatedUser,
  ) {
    if (id === actor.id) {
      throw new ForbiddenException(
        'نمی‌توانید دسترسی مدیریتی حساب خودتان را حذف کنید',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({
          where: { id },
          include: {
            userRoles: {
              include: {
                role: true,
              },
            },
          },
        });

        if (!target) {
          throw new NotFoundException(
            'مدیر موردنظر پیدا نشد',
          );
        }

        const adminRoles = target.userRoles.filter(
          (item) =>
            (ADMIN_ROLE_CODES as readonly string[]).includes(
              item.role.code,
            ),
        );

        if (adminRoles.length === 0) {
          throw new NotFoundException(
            'دسترسی مدیریتی برای این حساب پیدا نشد',
          );
        }

        const hasSuperAdmin = adminRoles.some(
          (item) => item.role.code === 'SUPER_ADMIN',
        );

        if (hasSuperAdmin && target.isActive) {
          await this.ensureAnotherSuperAdmin(tx, id);
        }

        const removedRoles = await tx.userRole.deleteMany({
          where: {
            userId: id,
            role: {
              code: {
                in: [...ADMIN_ROLE_CODES],
              },
            },
          },
        });

        const revoked = await tx.refreshToken.updateMany({
          where: {
            userId: id,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
          },
        });

        return {
          id,
          success: true,
          adminAccessRemoved: true,
          removedRoles: removedRoles.count,
          revokedSessions: revoked.count,
          userAccountPreserved: true,
        };
      },
      {
        isolationLevel: 'Serializable',
      },
    );
  }

  private async ensureAdminExists(id: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id,
        userRoles: {
          some: {
            role: {
              code: {
                in: [...ADMIN_ROLE_CODES],
              },
            },
          },
        },
      },
      select: {
        id: true,
      },
    });

    if (!user) {
      throw new NotFoundException(
        'مدیر موردنظر پیدا نشد',
      );
    }

    return user;
  }

  private async ensureAnotherSuperAdmin(
    tx: Prisma.TransactionClient,
    excludedUserId: string,
  ) {
    const count = await tx.user.count({
      where: {
        id: {
          not: excludedUserId,
        },
        isActive: true,
        userRoles: {
          some: {
            role: {
              code: 'SUPER_ADMIN',
            },
          },
        },
      },
    });

    if (count < 1) {
      throw new ForbiddenException(
        'عملیات مجاز نیست؛ باید حداقل یک مدیر اصلی فعال باقی بماند',
      );
    }
  }
}