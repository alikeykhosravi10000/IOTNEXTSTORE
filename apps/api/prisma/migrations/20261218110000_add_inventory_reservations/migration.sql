BEGIN TRY

BEGIN TRAN;

CREATE TABLE [dbo].[InventoryReservation] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderItemId] UNIQUEIDENTIFIER NOT NULL,
    [inventoryId] UNIQUEIDENTIFIER NOT NULL,
    [quantity] INT NOT NULL,
    [status] NVARCHAR(20) NOT NULL CONSTRAINT [InventoryReservation_status_df] DEFAULT N'ACTIVE',
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [InventoryReservation_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [releasedAt] DATETIME2,
    CONSTRAINT [InventoryReservation_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [InventoryReservation_orderItemId_inventoryId_key] UNIQUE NONCLUSTERED ([orderItemId], [inventoryId])
);

CREATE NONCLUSTERED INDEX [InventoryReservation_inventoryId_status_idx]
ON [dbo].[InventoryReservation] ([inventoryId], [status]);

CREATE NONCLUSTERED INDEX [InventoryReservation_orderItemId_status_idx]
ON [dbo].[InventoryReservation] ([orderItemId], [status]);

ALTER TABLE [dbo].[InventoryReservation]
ADD CONSTRAINT [InventoryReservation_orderItemId_fkey]
FOREIGN KEY ([orderItemId])
REFERENCES [dbo].[OrderItem] ([id])
ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE [dbo].[InventoryReservation]
ADD CONSTRAINT [InventoryReservation_inventoryId_fkey]
FOREIGN KEY ([inventoryId])
REFERENCES [dbo].[Inventory] ([id])
ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;

THROW;

END CATCH