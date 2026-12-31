import { IsUUID } from 'class-validator';

export class CancelOperationDto {
  @IsUUID()
  idempotencyKey!: string;
}
