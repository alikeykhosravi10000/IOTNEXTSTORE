BEGIN TRY

BEGIN TRAN;

-- CreateSchema
IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'dbo') EXEC sp_executesql N'CREATE SCHEMA [dbo];';

-- CreateTable
CREATE TABLE [dbo].[User] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [email] NVARCHAR(255) NOT NULL,
    [passwordHash] NVARCHAR(255) NOT NULL,
    [firstName] NVARCHAR(100),
    [lastName] NVARCHAR(100),
    [phone] NVARCHAR(30),
    [isActive] BIT NOT NULL CONSTRAINT [User_isActive_df] DEFAULT 1,
    [emailVerifiedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [User_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [User_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [User_email_key] UNIQUE NONCLUSTERED ([email])
);

-- CreateTable
CREATE TABLE [dbo].[Role] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(50) NOT NULL,
    [name] NVARCHAR(100) NOT NULL,
    [description] NVARCHAR(500),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Role_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Role_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Role_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[UserRole] (
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [roleId] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [UserRole_pkey] PRIMARY KEY CLUSTERED ([userId],[roleId])
);

-- CreateTable
CREATE TABLE [dbo].[RefreshToken] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [tokenHash] NVARCHAR(255) NOT NULL,
    [expiresAt] DATETIME2 NOT NULL,
    [revokedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RefreshToken_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [RefreshToken_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RefreshToken_tokenHash_key] UNIQUE NONCLUSTERED ([tokenHash])
);

-- CreateTable
CREATE TABLE [dbo].[Address] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER,
    [title] NVARCHAR(100),
    [recipient] NVARCHAR(150) NOT NULL,
    [phone] NVARCHAR(30) NOT NULL,
    [province] NVARCHAR(100) NOT NULL,
    [city] NVARCHAR(100) NOT NULL,
    [postalCode] NVARCHAR(30),
    [addressLine] NVARCHAR(1000) NOT NULL,
    [isDefault] BIT NOT NULL CONSTRAINT [Address_isDefault_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Address_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Address_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Brand] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [name] NVARCHAR(150) NOT NULL,
    [slug] NVARCHAR(180) NOT NULL,
    [isActive] BIT NOT NULL CONSTRAINT [Brand_isActive_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Brand_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Brand_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Brand_slug_key] UNIQUE NONCLUSTERED ([slug])
);

-- CreateTable
CREATE TABLE [dbo].[Category] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [parentId] UNIQUEIDENTIFIER,
    [name] NVARCHAR(150) NOT NULL,
    [slug] NVARCHAR(180) NOT NULL,
    [description] NVARCHAR(max),
    [sortOrder] INT NOT NULL CONSTRAINT [Category_sortOrder_df] DEFAULT 0,
    [isActive] BIT NOT NULL CONSTRAINT [Category_isActive_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Category_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Category_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Category_slug_key] UNIQUE NONCLUSTERED ([slug])
);

-- CreateTable
CREATE TABLE [dbo].[Product] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [brandId] UNIQUEIDENTIFIER,
    [name] NVARCHAR(250) NOT NULL,
    [slug] NVARCHAR(280) NOT NULL,
    [shortDescription] NVARCHAR(500),
    [description] NVARCHAR(max),
    [isActive] BIT NOT NULL CONSTRAINT [Product_isActive_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Product_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Product_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Product_slug_key] UNIQUE NONCLUSTERED ([slug])
);

-- CreateTable
CREATE TABLE [dbo].[ProductCategory] (
    [productId] UNIQUEIDENTIFIER NOT NULL,
    [categoryId] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [ProductCategory_pkey] PRIMARY KEY CLUSTERED ([productId],[categoryId])
);

-- CreateTable
CREATE TABLE [dbo].[ProductVariant] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [productId] UNIQUEIDENTIFIER NOT NULL,
    [sku] NVARCHAR(100) NOT NULL,
    [barcode] NVARCHAR(100),
    [name] NVARCHAR(200) NOT NULL,
    [price] DECIMAL(19,4) NOT NULL,
    [compareAtPrice] DECIMAL(19,4),
    [costPrice] DECIMAL(19,4),
    [currencyCode] NVARCHAR(3) NOT NULL CONSTRAINT [ProductVariant_currencyCode_df] DEFAULT 'IRT',
    [weightGrams] INT,
    [isDefault] BIT NOT NULL CONSTRAINT [ProductVariant_isDefault_df] DEFAULT 0,
    [isActive] BIT NOT NULL CONSTRAINT [ProductVariant_isActive_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ProductVariant_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [ProductVariant_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ProductVariant_sku_key] UNIQUE NONCLUSTERED ([sku]),
    CONSTRAINT [ProductVariant_id_productId_key] UNIQUE NONCLUSTERED ([id],[productId])
);

-- CreateTable
CREATE TABLE [dbo].[AttributeDefinition] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(100) NOT NULL,
    [name] NVARCHAR(150) NOT NULL,
    [dataType] NVARCHAR(30) NOT NULL CONSTRAINT [AttributeDefinition_dataType_df] DEFAULT 'TEXT',
    [unit] NVARCHAR(50),
    [isFilterable] BIT NOT NULL CONSTRAINT [AttributeDefinition_isFilterable_df] DEFAULT 0,
    [isActive] BIT NOT NULL CONSTRAINT [AttributeDefinition_isActive_df] DEFAULT 1,
    [sortOrder] INT NOT NULL CONSTRAINT [AttributeDefinition_sortOrder_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AttributeDefinition_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [AttributeDefinition_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AttributeDefinition_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[ProductAttributeValue] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [productId] UNIQUEIDENTIFIER NOT NULL,
    [attributeId] UNIQUEIDENTIFIER NOT NULL,
    [value] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [ProductAttributeValue_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ProductAttributeValue_productId_attributeId_key] UNIQUE NONCLUSTERED ([productId],[attributeId])
);

-- CreateTable
CREATE TABLE [dbo].[VariantAttributeValue] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [variantId] UNIQUEIDENTIFIER NOT NULL,
    [attributeId] UNIQUEIDENTIFIER NOT NULL,
    [value] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [VariantAttributeValue_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VariantAttributeValue_variantId_attributeId_key] UNIQUE NONCLUSTERED ([variantId],[attributeId])
);

-- CreateTable
CREATE TABLE [dbo].[ProductImage] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [productId] UNIQUEIDENTIFIER NOT NULL,
    [variantId] UNIQUEIDENTIFIER,
    [url] NVARCHAR(2048) NOT NULL,
    [alt] NVARCHAR(250),
    [sortOrder] INT NOT NULL CONSTRAINT [ProductImage_sortOrder_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ProductImage_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [ProductImage_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Warehouse] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(50) NOT NULL,
    [name] NVARCHAR(150) NOT NULL,
    [isActive] BIT NOT NULL CONSTRAINT [Warehouse_isActive_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Warehouse_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Warehouse_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Warehouse_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[Inventory] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [variantId] UNIQUEIDENTIFIER NOT NULL,
    [warehouseId] UNIQUEIDENTIFIER NOT NULL,
    [quantityOnHand] INT NOT NULL CONSTRAINT [Inventory_quantityOnHand_df] DEFAULT 0,
    [quantityReserved] INT NOT NULL CONSTRAINT [Inventory_quantityReserved_df] DEFAULT 0,
    [reorderPoint] INT NOT NULL CONSTRAINT [Inventory_reorderPoint_df] DEFAULT 0,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Inventory_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Inventory_variantId_warehouseId_key] UNIQUE NONCLUSTERED ([variantId],[warehouseId])
);

-- CreateTable
CREATE TABLE [dbo].[StockMovement] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [variantId] UNIQUEIDENTIFIER NOT NULL,
    [warehouseId] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER,
    [movementType] NVARCHAR(30) NOT NULL,
    [quantityDelta] INT NOT NULL,
    [reason] NVARCHAR(500),
    [referenceType] NVARCHAR(50),
    [referenceId] NVARCHAR(100),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [StockMovement_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [StockMovement_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Cart] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [status] NVARCHAR(30) NOT NULL CONSTRAINT [Cart_status_df] DEFAULT 'ACTIVE',
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Cart_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Cart_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[CartItem] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [cartId] UNIQUEIDENTIFIER NOT NULL,
    [variantId] UNIQUEIDENTIFIER NOT NULL,
    [quantity] INT NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CartItem_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CartItem_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CartItem_cartId_variantId_key] UNIQUE NONCLUSTERED ([cartId],[variantId])
);

-- CreateTable
CREATE TABLE [dbo].[Order] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderNumber] NVARCHAR(50) NOT NULL,
    [userId] UNIQUEIDENTIFIER,
    [status] NVARCHAR(30) NOT NULL CONSTRAINT [Order_status_df] DEFAULT 'PENDING',
    [currencyCode] NVARCHAR(3) NOT NULL CONSTRAINT [Order_currencyCode_df] DEFAULT 'IRT',
    [subtotal] DECIMAL(19,4) NOT NULL,
    [discountTotal] DECIMAL(19,4) NOT NULL CONSTRAINT [Order_discountTotal_df] DEFAULT 0,
    [shippingTotal] DECIMAL(19,4) NOT NULL CONSTRAINT [Order_shippingTotal_df] DEFAULT 0,
    [grandTotal] DECIMAL(19,4) NOT NULL,
    [recipient] NVARCHAR(150) NOT NULL,
    [phone] NVARCHAR(30) NOT NULL,
    [province] NVARCHAR(100) NOT NULL,
    [city] NVARCHAR(100) NOT NULL,
    [postalCode] NVARCHAR(30),
    [addressLine] NVARCHAR(1000) NOT NULL,
    [customerNote] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Order_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Order_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Order_orderNumber_key] UNIQUE NONCLUSTERED ([orderNumber])
);

-- CreateTable
CREATE TABLE [dbo].[OrderItem] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [variantId] UNIQUEIDENTIFIER NOT NULL,
    [productName] NVARCHAR(250) NOT NULL,
    [variantName] NVARCHAR(200) NOT NULL,
    [sku] NVARCHAR(100) NOT NULL,
    [unitPrice] DECIMAL(19,4) NOT NULL,
    [quantity] INT NOT NULL,
    [lineTotal] DECIMAL(19,4) NOT NULL,
    CONSTRAINT [OrderItem_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Payment] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [provider] NVARCHAR(50) NOT NULL,
    [amount] DECIMAL(19,4) NOT NULL,
    [currencyCode] NVARCHAR(3) NOT NULL CONSTRAINT [Payment_currencyCode_df] DEFAULT 'IRT',
    [status] NVARCHAR(30) NOT NULL CONSTRAINT [Payment_status_df] DEFAULT 'PENDING',
    [providerTransactionId] NVARCHAR(200),
    [authority] NVARCHAR(200),
    [paidAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Payment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Payment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Shipment] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [carrier] NVARCHAR(100),
    [trackingCode] NVARCHAR(150),
    [status] NVARCHAR(30) NOT NULL CONSTRAINT [Shipment_status_df] DEFAULT 'PENDING',
    [shippedAt] DATETIME2,
    [deliveredAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Shipment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Shipment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Coupon] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [code] NVARCHAR(100) NOT NULL,
    [discountType] NVARCHAR(30) NOT NULL,
    [discountValue] DECIMAL(19,4) NOT NULL,
    [minOrderAmount] DECIMAL(19,4),
    [maxDiscountAmount] DECIMAL(19,4),
    [usageLimit] INT,
    [perUserLimit] INT,
    [startsAt] DATETIME2,
    [endsAt] DATETIME2,
    [isActive] BIT NOT NULL CONSTRAINT [Coupon_isActive_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Coupon_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Coupon_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Coupon_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[CouponRedemption] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [couponId] UNIQUEIDENTIFIER NOT NULL,
    [orderId] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER,
    [discountAmount] DECIMAL(19,4) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CouponRedemption_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [CouponRedemption_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CouponRedemption_orderId_key] UNIQUE NONCLUSTERED ([orderId])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [User_phone_idx] ON [dbo].[User]([phone]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [User_isActive_idx] ON [dbo].[User]([isActive]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [UserRole_roleId_idx] ON [dbo].[UserRole]([roleId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RefreshToken_userId_expiresAt_idx] ON [dbo].[RefreshToken]([userId], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Address_userId_idx] ON [dbo].[Address]([userId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Category_parentId_idx] ON [dbo].[Category]([parentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Category_isActive_sortOrder_idx] ON [dbo].[Category]([isActive], [sortOrder]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Product_brandId_idx] ON [dbo].[Product]([brandId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Product_isActive_idx] ON [dbo].[Product]([isActive]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Product_name_idx] ON [dbo].[Product]([name]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductCategory_categoryId_idx] ON [dbo].[ProductCategory]([categoryId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductVariant_productId_isActive_idx] ON [dbo].[ProductVariant]([productId], [isActive]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductVariant_barcode_idx] ON [dbo].[ProductVariant]([barcode]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductAttributeValue_attributeId_idx] ON [dbo].[ProductAttributeValue]([attributeId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VariantAttributeValue_attributeId_idx] ON [dbo].[VariantAttributeValue]([attributeId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductImage_productId_sortOrder_idx] ON [dbo].[ProductImage]([productId], [sortOrder]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ProductImage_variantId_idx] ON [dbo].[ProductImage]([variantId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Inventory_warehouseId_idx] ON [dbo].[Inventory]([warehouseId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [StockMovement_variantId_createdAt_idx] ON [dbo].[StockMovement]([variantId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [StockMovement_warehouseId_createdAt_idx] ON [dbo].[StockMovement]([warehouseId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Cart_userId_status_idx] ON [dbo].[Cart]([userId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CartItem_variantId_idx] ON [dbo].[CartItem]([variantId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Order_userId_createdAt_idx] ON [dbo].[Order]([userId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Order_status_createdAt_idx] ON [dbo].[Order]([status], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OrderItem_orderId_idx] ON [dbo].[OrderItem]([orderId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OrderItem_variantId_idx] ON [dbo].[OrderItem]([variantId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Payment_orderId_createdAt_idx] ON [dbo].[Payment]([orderId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Payment_providerTransactionId_idx] ON [dbo].[Payment]([providerTransactionId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Shipment_orderId_idx] ON [dbo].[Shipment]([orderId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Shipment_trackingCode_idx] ON [dbo].[Shipment]([trackingCode]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Coupon_isActive_startsAt_endsAt_idx] ON [dbo].[Coupon]([isActive], [startsAt], [endsAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CouponRedemption_couponId_createdAt_idx] ON [dbo].[CouponRedemption]([couponId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CouponRedemption_userId_createdAt_idx] ON [dbo].[CouponRedemption]([userId], [createdAt]);

-- AddForeignKey
ALTER TABLE [dbo].[UserRole] ADD CONSTRAINT [UserRole_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[UserRole] ADD CONSTRAINT [UserRole_roleId_fkey] FOREIGN KEY ([roleId]) REFERENCES [dbo].[Role]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RefreshToken] ADD CONSTRAINT [RefreshToken_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Address] ADD CONSTRAINT [Address_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Category] ADD CONSTRAINT [Category_parentId_fkey] FOREIGN KEY ([parentId]) REFERENCES [dbo].[Category]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Product] ADD CONSTRAINT [Product_brandId_fkey] FOREIGN KEY ([brandId]) REFERENCES [dbo].[Brand]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ProductCategory] ADD CONSTRAINT [ProductCategory_productId_fkey] FOREIGN KEY ([productId]) REFERENCES [dbo].[Product]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ProductCategory] ADD CONSTRAINT [ProductCategory_categoryId_fkey] FOREIGN KEY ([categoryId]) REFERENCES [dbo].[Category]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ProductVariant] ADD CONSTRAINT [ProductVariant_productId_fkey] FOREIGN KEY ([productId]) REFERENCES [dbo].[Product]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ProductAttributeValue] ADD CONSTRAINT [ProductAttributeValue_productId_fkey] FOREIGN KEY ([productId]) REFERENCES [dbo].[Product]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ProductAttributeValue] ADD CONSTRAINT [ProductAttributeValue_attributeId_fkey] FOREIGN KEY ([attributeId]) REFERENCES [dbo].[AttributeDefinition]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VariantAttributeValue] ADD CONSTRAINT [VariantAttributeValue_variantId_fkey] FOREIGN KEY ([variantId]) REFERENCES [dbo].[ProductVariant]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VariantAttributeValue] ADD CONSTRAINT [VariantAttributeValue_attributeId_fkey] FOREIGN KEY ([attributeId]) REFERENCES [dbo].[AttributeDefinition]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ProductImage] ADD CONSTRAINT [ProductImage_productId_fkey] FOREIGN KEY ([productId]) REFERENCES [dbo].[Product]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ProductImage] ADD CONSTRAINT [ProductImage_variantId_productId_fkey] FOREIGN KEY ([variantId], [productId]) REFERENCES [dbo].[ProductVariant]([id],[productId]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Inventory] ADD CONSTRAINT [Inventory_variantId_fkey] FOREIGN KEY ([variantId]) REFERENCES [dbo].[ProductVariant]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[Inventory] ADD CONSTRAINT [Inventory_warehouseId_fkey] FOREIGN KEY ([warehouseId]) REFERENCES [dbo].[Warehouse]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[StockMovement] ADD CONSTRAINT [StockMovement_variantId_fkey] FOREIGN KEY ([variantId]) REFERENCES [dbo].[ProductVariant]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[StockMovement] ADD CONSTRAINT [StockMovement_warehouseId_fkey] FOREIGN KEY ([warehouseId]) REFERENCES [dbo].[Warehouse]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[StockMovement] ADD CONSTRAINT [StockMovement_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[Cart] ADD CONSTRAINT [Cart_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CartItem] ADD CONSTRAINT [CartItem_cartId_fkey] FOREIGN KEY ([cartId]) REFERENCES [dbo].[Cart]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CartItem] ADD CONSTRAINT [CartItem_variantId_fkey] FOREIGN KEY ([variantId]) REFERENCES [dbo].[ProductVariant]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[Order] ADD CONSTRAINT [Order_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[OrderItem] ADD CONSTRAINT [OrderItem_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Order]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[OrderItem] ADD CONSTRAINT [OrderItem_variantId_fkey] FOREIGN KEY ([variantId]) REFERENCES [dbo].[ProductVariant]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[Payment] ADD CONSTRAINT [Payment_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Order]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Shipment] ADD CONSTRAINT [Shipment_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Order]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CouponRedemption] ADD CONSTRAINT [CouponRedemption_couponId_fkey] FOREIGN KEY ([couponId]) REFERENCES [dbo].[Coupon]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CouponRedemption] ADD CONSTRAINT [CouponRedemption_orderId_fkey] FOREIGN KEY ([orderId]) REFERENCES [dbo].[Order]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CouponRedemption] ADD CONSTRAINT [CouponRedemption_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Financial integrity constraints

-- ProductVariant: product price must be positive
ALTER TABLE [dbo].[ProductVariant]
ADD CONSTRAINT [CK_ProductVariant_Price_Positive]
CHECK ([price] > 0);

-- ProductVariant: optional prices cannot be negative
ALTER TABLE [dbo].[ProductVariant]
ADD CONSTRAINT [CK_ProductVariant_CompareAtPrice_NonNegative]
CHECK ([compareAtPrice] IS NULL OR [compareAtPrice] >= 0);

ALTER TABLE [dbo].[ProductVariant]
ADD CONSTRAINT [CK_ProductVariant_CostPrice_NonNegative]
CHECK ([costPrice] IS NULL OR [costPrice] >= 0);

-- Coupon: only percentage and fixed discounts are allowed
ALTER TABLE [dbo].[Coupon]
ADD CONSTRAINT [CK_Coupon_DiscountType]
CHECK ([discountType] IN (N'PERCENT', N'FIXED'));

-- Coupon: discount value must be positive; percentage cannot exceed 100
ALTER TABLE [dbo].[Coupon]
ADD CONSTRAINT [CK_Coupon_DiscountValue]
CHECK (
    [discountValue] > 0
    AND ([discountType] <> N'PERCENT' OR [discountValue] <= 100)
);

-- Coupon: optional monetary limits cannot be negative
ALTER TABLE [dbo].[Coupon]
ADD CONSTRAINT [CK_Coupon_MinOrderAmount_NonNegative]
CHECK ([minOrderAmount] IS NULL OR [minOrderAmount] >= 0);

ALTER TABLE [dbo].[Coupon]
ADD CONSTRAINT [CK_Coupon_MaxDiscountAmount_NonNegative]
CHECK ([maxDiscountAmount] IS NULL OR [maxDiscountAmount] >= 0);

-- Order: monetary totals cannot be negative
ALTER TABLE [dbo].[Order]
ADD CONSTRAINT [CK_Order_Totals_NonNegative]
CHECK (
    [subtotal] >= 0
    AND [discountTotal] >= 0
    AND [shippingTotal] >= 0
    AND [grandTotal] >= 0
);

-- Order: discount cannot exceed subtotal
ALTER TABLE [dbo].[Order]
ADD CONSTRAINT [CK_Order_Discount_NotExceedSubtotal]
CHECK ([discountTotal] <= [subtotal]);

-- Payment: payment amount must be positive
ALTER TABLE [dbo].[Payment]
ADD CONSTRAINT [CK_Payment_Amount_Positive]
CHECK ([amount] > 0);

-- CouponRedemption: applied discount cannot be negative
ALTER TABLE [dbo].[CouponRedemption]
ADD CONSTRAINT [CK_CouponRedemption_DiscountAmount_NonNegative]
CHECK ([discountAmount] >= 0);


-- Inventory: quantities must be non-negative
ALTER TABLE [dbo].[Inventory]
ADD CONSTRAINT [CK_Inventory_Quantities_NonNegative]
CHECK (
    [quantityOnHand] >= 0
    AND [quantityReserved] >= 0
    AND [reorderPoint] >= 0
);

-- Inventory: reserved quantity cannot exceed on-hand quantity
ALTER TABLE [dbo].[Inventory]
ADD CONSTRAINT [CK_Inventory_Reserved_NotExceedOnHand]
CHECK ([quantityReserved] <= [quantityOnHand]);

-- CartItem: quantity must be positive
ALTER TABLE [dbo].[CartItem]
ADD CONSTRAINT [CK_CartItem_Quantity_Positive]
CHECK ([quantity] > 0);

-- OrderItem: quantity must be positive
ALTER TABLE [dbo].[OrderItem]
ADD CONSTRAINT [CK_OrderItem_Quantity_Positive]
CHECK ([quantity] > 0);

-- OrderItem: line total must be positive
ALTER TABLE [dbo].[OrderItem]
ADD CONSTRAINT [CK_OrderItem_LineTotal_Positive]
CHECK ([lineTotal] > 0);

-- ProductVariant: only one default variant per product
CREATE UNIQUE NONCLUSTERED INDEX [UX_ProductVariant_OneDefaultPerProduct]
ON [dbo].[ProductVariant] ([productId])
WHERE [isDefault] = 1;

-- Address: only one default address per user
CREATE UNIQUE NONCLUSTERED INDEX [UX_Address_OneDefaultPerUser]
ON [dbo].[Address] ([userId])
WHERE [isDefault] = 1 AND [userId] IS NOT NULL;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
