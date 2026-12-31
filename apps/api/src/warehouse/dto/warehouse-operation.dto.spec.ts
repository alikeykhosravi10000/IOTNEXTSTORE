import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { CancelOperationDto } from './cancel-operation.dto.js';
import { CreateStockMovementDto } from './create-stock-movement.dto.js';
import { TransferStockDto } from './transfer-stock.dto.js';

const id = '11111111-1111-4111-8111-111111111111';

const cases = [
  [CreateStockMovementDto, { idempotencyKey: id, variantId: id, warehouseId: id, quantity: 1 }],
  [TransferStockDto, { idempotencyKey: id, variantId: id, sourceWarehouseId: id, destinationWarehouseId: id, quantity: 1 }],
] as const;

const invalid = async (type: new () => object, body: object) =>
  (await validate(plainToInstance(type, body))).map((error) => error.property);

describe('warehouse operation DTOs', () => {
  it('CancelOperationDto: requires a UUID idempotency key', async () => {
    expect(await invalid(CancelOperationDto, { idempotencyKey: id })).toEqual([]);
    expect(await invalid(CancelOperationDto, { idempotencyKey: 'abc' })).toEqual(['idempotencyKey']);
  });

  for (const [type, body] of cases) {
    it(`${type.name}: accepts a valid body`, async () => {
      expect(await invalid(type, body)).toEqual([]);
    });

    it(`${type.name}: rejects a bad quantity`, async () => {
      for (const quantity of [0, -1, 1.5, '2', null, 100_000_001]) {
        expect(await invalid(type, { ...body, quantity })).toEqual(['quantity']);
      }
    });

    it(`${type.name}: requires a UUID idempotency key`, async () => {
      for (const idempotencyKey of [undefined, '', 'abc', 5]) {
        expect(await invalid(type, { ...body, idempotencyKey })).toEqual(['idempotencyKey']);
      }
    });
  }
});
