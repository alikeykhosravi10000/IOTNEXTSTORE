
import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PublicListProductsDto } from './dto/public-list-products.dto.js';

const publicProductSelect = {
  id: true,
  name: true,
  slug: true,
  shortDescription: true,
  description: true,

  brand: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },

  categories: {
    where: {
      category: {
        isActive: true,
      },
    },
    select: {
      category: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
  },

  images: {
    where: {
      variantId: null,
    },
    orderBy: {
      sortOrder: 'asc',
    },
    select: {
      id: true,
      url: true,
      alt: true,
      sortOrder: true,
    },
  },

  attributeValues: {
    orderBy: {
      attribute: {
        sortOrder: 'asc',
      },
    },
    select: {
      id: true,
      value: true,
      attribute: {
        select: {
          id: true,
          code: true,
          name: true,
          dataType: true,
          unit: true,
        },
      },
    },
  },

  variants: {
    where: {
      isActive: true,
    },
    orderBy: [
      {
        isDefault: 'desc',
      },
      {
        createdAt: 'asc',
      },
    ],
    select: {
      id: true,
      name: true,
      price: true,
      compareAtPrice: true,
      currencyCode: true,
      weightGrams: true,
      isDefault: true,

      images: {
        orderBy: {
          sortOrder: 'asc',
        },
        select: {
          id: true,
          url: true,
          alt: true,
          sortOrder: true,
        },
      },

      attributeValues: {
        orderBy: {
          attribute: {
            sortOrder: 'asc',
          },
        },
        select: {
          id: true,
          value: true,
          attribute: {
            select: {
              id: true,
              code: true,
              name: true,
              dataType: true,
              unit: true,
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
} satisfies Prisma.ProductSelect;

type PublicProduct = Prisma.ProductGetPayload<{
  select: typeof publicProductSelect;
}>;

@Injectable()
export class PublicProductsService {
  constructor(
    private readonly prisma: PrismaService,
  ) { }

  private formatProduct(product: PublicProduct) {
    return {
      ...product,

      attributeValues: product.attributeValues.map((item) => ({
        id: item.id,
        value: item.value,
        attribute: item.attribute,
      })),

      variants: product.variants.map((variant) => {
        const availableStock = variant.inventories.reduce(
          (total, inventory) =>
            total +
            Math.max(
              0,
              inventory.quantityOnHand -
              inventory.quantityReserved,
            ),
          0,
        );

        const {
          inventories: _inventories,
          attributeValues,
          ...publicVariant
        } = variant;

        return {
          ...publicVariant,

          attributeValues: attributeValues.map((item) => ({
            id: item.id,
            value: item.value,
            attribute: item.attribute,
          })),

          availableStock,
          inStock: availableStock > 0,
        };
      }),
    };
  }

  async findAll(query: PublicListProductsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 12;
    const skip = (page - 1) * limit;

    const where: Prisma.ProductWhereInput = {
      isActive: true,

      variants: {
        some: {
          isActive: true,
        },
      },

      ...(query.brandId
        ? {
          brandId: query.brandId,
        }
        : {}),

      ...(query.categoryId
        ? {
          categories: {
            some: {
              categoryId: query.categoryId,
              category: {
                isActive: true,
              },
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
          ],
        }
        : {}),
    };

    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        select: publicProductSelect,
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
      }),

      this.prisma.product.count({
        where,
      }),
    ]);

    return {
      items: products.map((product) =>
        this.formatProduct(product),
      ),

      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOneBySlug(slug: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        slug,
        isActive: true,

        variants: {
          some: {
            isActive: true,
          },
        },
      },

      select: publicProductSelect,
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const [reviewSummary, reviews, relatedProducts] =
      await this.prisma.$transaction([
        this.prisma.productReview.aggregate({
          where: {
            productId: product.id,
            isApproved: true,
          },
          _avg: {
            rating: true,
          },
          _count: {
            _all: true,
          },
        }),

        this.prisma.productReview.findMany({
          where: {
            productId: product.id,
            isApproved: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: 10,
          select: {
            id: true,
            rating: true,
            title: true,
            comment: true,
            createdAt: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        }),

        this.prisma.product.findMany({
          where: {
            id: {
              not: product.id,
            },
            isActive: true,
            variants: {
              some: {
                isActive: true,
              },
            },
            categories: {
              some: {
                categoryId: {
                  in: product.categories.map(
                    (item) => item.category.id,
                  ),
                },
                category: {
                  isActive: true,
                },
              },
            },
          },
          take: 8,
          orderBy: {
            createdAt: 'desc',
          },
          select: {
            id: true,
            name: true,
            slug: true,
            shortDescription: true,
            brand: {
              select: {
                name: true,
              },
            },
            images: {
              where: {
                variantId: null,
              },
              orderBy: {
                sortOrder: 'asc',
              },
              take: 1,
              select: {
                id: true,
                url: true,
                alt: true,
              },
            },
            variants: {
              where: {
                isActive: true,
              },
              orderBy: [
                {
                  isDefault: 'desc',
                },
                {
                  createdAt: 'asc',
                },
              ],
              take: 1,
              select: {
                id: true,
                price: true,
                compareAtPrice: true,
                currencyCode: true,
              },
            },
          },
        }),
      ]);

    return {
      ...this.formatProduct(product),

      reviewSummary: {
        averageRating: reviewSummary._avg.rating ?? 0,
        totalReviews: reviewSummary._count._all,
      },

      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        title: review.title,
        comment: review.comment,
        createdAt: review.createdAt,
        author:
          [review.user.firstName, review.user.lastName]
            .filter(Boolean)
            .join(' ') || 'کاربر',
      })),

      relatedProducts,
    };
  }

  async findCategories() {
    return this.prisma.category.findMany({
      where: {
        isActive: true,

        products: {
          some: {
            product: {
              isActive: true,
              variants: {
                some: {
                  isActive: true,
                },
              },
            },
          },
        },
      },

      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        parentId: true,
        sortOrder: true,
      },

      orderBy: [
        {
          sortOrder: 'asc',
        },
        {
          name: 'asc',
        },
      ],
    });
  }
}