
BEGIN TRY
    BEGIN TRAN;

    -- 1. Remove old email unique constraint if it exists.
    IF EXISTS (
        SELECT 1
        FROM sys.key_constraints
        WHERE name = N'User_email_key'
          AND parent_object_id = OBJECT_ID(N'dbo.User')
    )
    BEGIN
        ALTER TABLE [dbo].[User]
        DROP CONSTRAINT [User_email_key];
    END;

    -- 2. Drop the existing email index before altering the column.
    IF EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'UX_User_Email_NotNull'
          AND object_id = OBJECT_ID(N'dbo.User')
    )
    BEGIN
        DROP INDEX [UX_User_Email_NotNull]
        ON [dbo].[User];
    END;

    -- 3. Remove the old non-unique phone index.
    IF EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'User_phone_idx'
          AND object_id = OBJECT_ID(N'dbo.User')
    )
    BEGIN
        DROP INDEX [User_phone_idx]
        ON [dbo].[User];
    END;

    -- 4. Make email optional.
    ALTER TABLE [dbo].[User]
    ALTER COLUMN [email] NVARCHAR(255) NULL;

    -- 5. Recreate unique email index.
    CREATE UNIQUE NONCLUSTERED INDEX
        [UX_User_Email_NotNull]
    ON [dbo].[User] ([email])
    WHERE [email] IS NOT NULL
      AND [email] <> N'';

    -- 6. Create unique phone index if missing.
    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'UX_User_Phone_NotNull'
          AND object_id = OBJECT_ID(N'dbo.User')
    )
    BEGIN
        CREATE UNIQUE NONCLUSTERED INDEX
            [UX_User_Phone_NotNull]
        ON [dbo].[User] ([phone])
        WHERE [phone] IS NOT NULL
          AND [phone] <> N'';
    END;

    -- 7. Add CUSTOMER role if missing.
    IF NOT EXISTS (
        SELECT 1
        FROM [dbo].[Role]
        WHERE [code] = N'CUSTOMER'
    )
    BEGIN
        INSERT INTO [dbo].[Role]
        (
            [id],
            [code],
            [name],
            [description],
            [createdAt]
        )
        VALUES
        (
            NEWID(),
            N'CUSTOMER',
            N'مشتری',
            N'نقش مشتری فروشگاه',
            SYSUTCDATETIME()
        );
    END;

    -- 8. Create PhoneOtp table if missing.
    IF OBJECT_ID(N'dbo.PhoneOtp', N'U') IS NULL
    BEGIN
        CREATE TABLE [dbo].[PhoneOtp] (
            [id] UNIQUEIDENTIFIER NOT NULL,
            [phone] NVARCHAR(30) NOT NULL,
            [purpose] NVARCHAR(30) NOT NULL,
            [codeHash] NVARCHAR(255) NOT NULL,
            [expiresAt] DATETIME2 NOT NULL,
            [consumedAt] DATETIME2 NULL,
            [attempts] INT NOT NULL
                CONSTRAINT [PhoneOtp_attempts_df] DEFAULT 0,
            [createdAt] DATETIME2 NOT NULL
                CONSTRAINT [PhoneOtp_createdAt_df]
                DEFAULT SYSUTCDATETIME(),

            CONSTRAINT [PhoneOtp_pkey]
                PRIMARY KEY CLUSTERED ([id])
        );
    END;

    -- 9. Create PhoneOtp indexes.
    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'PhoneOtp_phone_purpose_createdAt_idx'
          AND object_id = OBJECT_ID(N'dbo.PhoneOtp')
    )
    BEGIN
        CREATE NONCLUSTERED INDEX
            [PhoneOtp_phone_purpose_createdAt_idx]
        ON [dbo].[PhoneOtp]
        ([phone], [purpose], [createdAt]);
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'PhoneOtp_expiresAt_idx'
          AND object_id = OBJECT_ID(N'dbo.PhoneOtp')
    )
    BEGIN
        CREATE NONCLUSTERED INDEX
            [PhoneOtp_expiresAt_idx]
        ON [dbo].[PhoneOtp] ([expiresAt]);
    END;

    COMMIT TRAN;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
    BEGIN
        ROLLBACK TRAN;
    END;

    THROW;
END CATCH;