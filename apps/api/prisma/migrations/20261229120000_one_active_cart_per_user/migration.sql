BEGIN TRY

BEGIN TRAN;

-- Block cart writes until the index exists
DECLARE @lock INT =
    (SELECT TOP (1) 1 FROM [dbo].[Cart] WITH (TABLOCKX, HOLDLOCK));
SET @lock =
    (SELECT TOP (1) 1 FROM [dbo].[CartItem] WITH (TABLOCKX, HOLDLOCK));

-- A user may already have several ACTIVE carts. The newest one is kept (it is
-- the one the cart page shows), the items of the others are merged into it,
-- and the others are then marked ABANDONED. Nothing is deleted. CONVERTED and
-- ABANDONED carts that already exist are not touched.
DECLARE @duplicate TABLE (
    [cartId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
    [keeperId] UNIQUEIDENTIFIER NOT NULL
);

INSERT INTO @duplicate ([cartId], [keeperId])
SELECT [id], [keeperId]
FROM (
    SELECT
        [id],
        FIRST_VALUE([id]) OVER (
            PARTITION BY [userId]
            ORDER BY [createdAt] DESC, [id] DESC
        ) AS [keeperId],
        COUNT(*) OVER (PARTITION BY [userId]) AS [carts]
    FROM [dbo].[Cart]
    WHERE [status] = N'ACTIVE'
) AS [active]
WHERE [carts] > 1;

-- Merge policy for a variant found in several carts: add the quantities, but
-- do not let the merge go above the sellable stock. The result is never lower
-- than the largest quantity one of the carts already had, so no item is lost
-- or reduced when stock is short. A variant found in one cart keeps its
-- quantity.
DECLARE @merged TABLE (
    [keeperId] UNIQUEIDENTIFIER NOT NULL,
    [variantId] UNIQUEIDENTIFIER NOT NULL,
    [quantity] INT NOT NULL,
    [createdAt] DATETIME2 NOT NULL,
    PRIMARY KEY ([keeperId], [variantId])
);

WITH [totals] AS (
    SELECT
        d.[keeperId],
        i.[variantId],
        SUM(CAST(i.[quantity] AS BIGINT)) AS [total],
        MAX(i.[quantity]) AS [largest],
        MIN(i.[createdAt]) AS [createdAt]
    FROM [dbo].[CartItem] AS i
    INNER JOIN @duplicate AS d ON d.[cartId] = i.[cartId]
    GROUP BY d.[keeperId], i.[variantId]
),
[stock] AS (
    SELECT
        v.[variantId],
        SUM(CAST(
            CASE
                WHEN v.[quantityOnHand] > v.[quantityReserved]
                    THEN v.[quantityOnHand] - v.[quantityReserved]
                ELSE 0
            END AS BIGINT
        )) AS [available]
    FROM [dbo].[Inventory] AS v
    INNER JOIN [dbo].[Warehouse] AS w ON w.[id] = v.[warehouseId]
    WHERE w.[isActive] = 1
    GROUP BY v.[variantId]
)
INSERT INTO @merged ([keeperId], [variantId], [quantity], [createdAt])
SELECT
    t.[keeperId],
    t.[variantId],
    CASE
        WHEN t.[total] <= COALESCE(s.[available], 0) THEN t.[total]
        WHEN COALESCE(s.[available], 0) > t.[largest] THEN s.[available]
        ELSE t.[largest]
    END,
    t.[createdAt]
FROM [totals] AS t
LEFT JOIN [stock] AS s ON s.[variantId] = t.[variantId];

-- Variants the kept cart already has
UPDATE i
SET [quantity] = m.[quantity],
    [updatedAt] = SYSUTCDATETIME()
FROM [dbo].[CartItem] AS i
INNER JOIN @merged AS m
    ON m.[keeperId] = i.[cartId] AND m.[variantId] = i.[variantId]
WHERE i.[quantity] <> m.[quantity];

-- Variants only the other carts have
INSERT INTO [dbo].[CartItem]
    ([id], [cartId], [variantId], [quantity], [createdAt], [updatedAt])
SELECT
    NEWID(),
    m.[keeperId],
    m.[variantId],
    m.[quantity],
    m.[createdAt],
    SYSUTCDATETIME()
FROM @merged AS m
WHERE NOT EXISTS (
    SELECT 1
    FROM [dbo].[CartItem] AS i
    WHERE i.[cartId] = m.[keeperId] AND i.[variantId] = m.[variantId]
);

-- The other carts keep their own rows as a record; the app never reads them
UPDATE [dbo].[Cart]
SET [status] = N'ABANDONED',
    [updatedAt] = SYSUTCDATETIME()
WHERE [id] IN (
    SELECT [cartId] FROM @duplicate WHERE [cartId] <> [keeperId]
);

-- Cart: only one ACTIVE cart per user
CREATE UNIQUE NONCLUSTERED INDEX [UX_Cart_OneActivePerUser]
ON [dbo].[Cart] ([userId])
WHERE [status] = N'ACTIVE';

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW;

END CATCH
