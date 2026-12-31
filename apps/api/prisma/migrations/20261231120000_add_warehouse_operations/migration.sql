BEGIN TRY

BEGIN TRAN;

-- Idempotency records of warehouse operations. A new table only: no existing
-- row is read or changed.
CREATE TABLE [dbo].[WarehouseOperation] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [idempotencyKey] NVARCHAR(36) NOT NULL,
    [operationType] NVARCHAR(20) NOT NULL,
    [requestHash] NVARCHAR(64) NOT NULL,
    [response] NVARCHAR(max) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [WarehouseOperation_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [WarehouseOperation_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [WarehouseOperation_idempotencyKey_key] UNIQUE NONCLUSTERED ([idempotencyKey])
);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;

THROW;

END CATCH
