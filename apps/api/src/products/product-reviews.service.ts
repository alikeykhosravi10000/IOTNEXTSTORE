import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import { CreateProductReviewDto } from './dto/create-product-review.dto.js';

@Injectable()
export class ProductReviewsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async create(
    productId: string,
    userId: string,
    dto: CreateProductReviewDto,
  ) {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        isActive: true,
      },
      select: {
        id: true,
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const existingReview =
      await this.prisma.productReview.findUnique({
        where: {
          productId_userId: {
            productId,
            userId,
          },
        },
        select: {
          id: true,
        },
      });

    if (existingReview) {
      throw new ConflictException(
        'You have already reviewed this product',
      );
    }

    return this.prisma.productReview.create({
      data: {
        productId,
        userId,
        rating: dto.rating,
        title: dto.title?.trim() || null,
        comment: dto.comment?.trim() || null,
        isApproved: false,
      },
      select: {
        id: true,
        rating: true,
        title: true,
        comment: true,
        isApproved: true,
        createdAt: true,
      },
    });
  }

  async findApproved(productId: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        isActive: true,
      },
      select: {
        id: true,
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const [reviews, aggregate] = await this.prisma.$transaction([
      this.prisma.productReview.findMany({
        where: {
          productId,
          isApproved: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 50,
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

      this.prisma.productReview.aggregate({
        where: {
          productId,
          isApproved: true,
        },
        _avg: {
          rating: true,
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    return {
      items: reviews.map((review) => ({
        ...review,
        author:
          [review.user.firstName, review.user.lastName]
            .filter(Boolean)
            .join(' ') || 'کاربر',
        user: undefined,
      })),
      summary: {
        averageRating: aggregate._avg.rating ?? 0,
        totalReviews: aggregate._count._all,
      },
    };
  }

  async findPending() {
    return this.prisma.productReview.findMany({
      where: {
        isApproved: false,
      },
      orderBy: {
        createdAt: 'asc',
      },
      select: {
        id: true,
        rating: true,
        title: true,
        comment: true,
        createdAt: true,
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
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
    });
  }

  async approve(reviewId: string) {
    const review = await this.prisma.productReview.findUnique({
      where: {
        id: reviewId,
      },
      select: {
        id: true,
        isApproved: true,
      },
    });

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    if (review.isApproved) {
      return review;
    }

    return this.prisma.productReview.update({
      where: {
        id: reviewId,
      },
      data: {
        isApproved: true,
      },
      select: {
        id: true,
        rating: true,
        title: true,
        comment: true,
        isApproved: true,
        updatedAt: true,
      },
    });
  }
}
