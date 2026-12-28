
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { AdminUsersService } from './admin-users.service.js';
import { CreateAdminUserDto } from './dto/create-admin-user.dto.js';
import { UpdateAdminUserDto } from './dto/update-admin-user.dto.js';
import { UpdateAdminRolesDto } from './dto/update-admin-roles.dto.js';
import { UpdateAdminStatusDto } from './dto/update-admin-status.dto.js';
import { ListAdminUsersDto } from './dto/list-admin-users.dto.js';
import { ResetAdminPasswordDto } from './dto/reset-admin-password.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminUsersController {
  constructor(private readonly service: AdminUsersService) {}

  @Get()
  list(@Query() query: ListAdminUsersDto) {
    return this.service.list(query);
  }

  @Get('roles')
  getRoles() {
    return this.service.getRoles();
  }

  @Post()
  create(@Body() dto: CreateAdminUserDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminUserDto,
  ) {
    return this.service.update(id, dto);
  }

  @Patch(':id/roles')
  updateRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminRolesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.updateRoles(id, dto, actor);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.updateStatus(id, dto, actor);
  }

  @Post(':id/revoke-sessions')
  revokeSessions(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.revokeSessions(id);
  }

  @Post(':id/reset-password')
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetAdminPasswordDto,
  ) {
    return this.service.resetPassword(id, dto);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.removeAdminAccess(id, actor);
  }
}