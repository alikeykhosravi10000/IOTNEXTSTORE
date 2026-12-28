BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[ProductReview] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [productId] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [rating] INT NOT NULL,
    [title] NVARCHAR(200),
    [comment] NVARCHAR(2000),
    [isApproved] BIT NOT NULL CONSTRAINT [ProductReview_isApproved_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ProductReview_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [ProductReview_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ProductReview_productId_userId_key] UNIQUE NONCLUSTERED ([productId],[userId])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductReview_productId_isApproved_createdAt_idx] ON [dbo].[ProductReview]([productId], [isApproved], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductReview_userId_idx] ON [dbo].[ProductReview]([userId]);

-- AddForeignKey
ALTER TABLE [dbo].[ProductReview] ADD CONSTRAINT [ProductReview_productId_fkey] FOREIGN KEY ([productId]) REFERENCES [dbo].[Product]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ProductReview] ADD CONSTRAINT [ProductReview_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
