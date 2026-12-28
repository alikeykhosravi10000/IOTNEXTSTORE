import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ADMIN_ROLE_CODES } from '../auth.constants.js';

import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface.js';

interface AccessPayload {
  sub: string;
  email: string | null;
}

interface AuthenticatedRequest {
  headers: Record<string, string | undefined>;
  user?: AuthenticatedUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(
    context: ExecutionContext,
  ): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    const authorization = request.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Authentication required',
      );
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      throw new UnauthorizedException(
        'Invalid access token',
      );
    }

    let payload: AccessPayload;

    try {
      payload =
        await this.jwtService.verifyAsync<AccessPayload>(
          token,
          {
            algorithms: ['HS256'],
          },
        );
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired access token',
      );
    }

    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      !(
        typeof payload.email === 'string' ||
        payload.email === null
      )
    ) {
      throw new UnauthorizedException(
        'Invalid access token payload',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: {
        id: payload.sub,
      },
      include: {
        userRoles: {
          include: {
            role: true,
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException(
        'User is inactive or unavailable',
      );
    }

    const currentEmail =
      user.email?.trim().toLowerCase() ?? null;

    const tokenEmail =
      payload.email?.trim().toLowerCase() ?? null;

    if (currentEmail !== tokenEmail) {
      throw new UnauthorizedException(
        'Access token is no longer valid',
      );
    }

    const roles = user.userRoles.map(
      (item) => item.role.code,
    );

    const hasAdminRole = roles.some((role) =>
      (ADMIN_ROLE_CODES as readonly string[]).includes(
        role,
      ),
    );

    if (!hasAdminRole) {
      throw new ForbiddenException(
        'Administrative access required',
      );
    }

    request.user = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      roles,
    };

    return true;
  }
}