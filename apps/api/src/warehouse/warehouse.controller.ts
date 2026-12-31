
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

import { WarehouseService } from './warehouse.service.js';

import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';
import { ListInventoryDto } from './dto/list-inventory.dto.js';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto.js';
import { TransferStockDto } from './dto/transfer-stock.dto.js';
import { CancelOperationDto } from './dto/cancel-operation.dto.js';
import { UpdateReorderPointDto } from './dto/update-reorder-point.dto.js';
import { ListStockMovementsDto } from './dto/list-stock-movements.dto.js';

interface AuthenticatedRequest {
  user: AuthenticatedUser;
}

@Controller('admin/warehouse')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN', 'WAREHOUSE_MANAGER')
export class WarehouseController {
  constructor(
    private readonly warehouseService: WarehouseService,
  ) {}

  // Dashboard
  @Get('dashboard')
  getDashboard() {
    return this.warehouseService.getDashboard();
  }

  // Product and variant search
  @Get('products/search')
  searchProductVariants(
    @Query('search') search?: string,
  ) {
    return this.warehouseService.searchProductVariants(search);
  }

  // Warehouse list
  @Get()
  findWarehouses() {
    return this.warehouseService.findWarehouses();
  }

  // Create warehouse
  @Post()
  createWarehouse(
    @Body() dto: CreateWarehouseDto,
  ) {
    return this.warehouseService.createWarehouse(dto);
  }

  // Inventory list
  @Get('inventory/list')
  findInventory(
    @Query() query: ListInventoryDto,
  ) {
    return this.warehouseService.findInventory(query);
  }

  // Update inventory reorder point
  @Patch('inventory/reorder-point')
  updateReorderPoint(
    @Body() dto: UpdateReorderPointDto,
  ) {
    return this.warehouseService.updateReorderPoint(dto);
  }

  // Stock in
  @Post('stock-in')
  stockIn(
    @Body() dto: CreateStockMovementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.warehouseService.stockIn(dto, request.user);
  }

  // Stock out
  @Post('stock-out')
  stockOut(
    @Body() dto: CreateStockMovementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.warehouseService.stockOut(dto, request.user);
  }

  // Transfer stock
  @Post('transfer')
  transferStock(
    @Body() dto: TransferStockDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.warehouseService.transferStock(dto, request.user);
  }

  // Cancel an unconfirmed stock operation
  @Post('operations/cancel')
  cancelOperation(
    @Body() dto: CancelOperationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.warehouseService.cancelOperation(dto, request.user);
  }

  // Stock movement history
  @Get('movements/list')
  findMovements(
    @Query() query: ListStockMovementsDto,
  ) {
    return this.warehouseService.findMovements(query);
  }

  // Get warehouse by ID
  @Get(':id')
  findWarehouse(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.warehouseService.findWarehouse(id);
  }

  // Update warehouse
  @Patch(':id')
  updateWarehouse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWarehouseDto,
  ) {
    return this.warehouseService.updateWarehouse(id, dto);
  }
}
