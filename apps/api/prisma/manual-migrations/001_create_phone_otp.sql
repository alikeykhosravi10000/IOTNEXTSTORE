
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N'dbo.PhoneOtp', N'U') IS NULL
    BEGIN
        CREATE TABLE [dbo].[PhoneOtp]
        (
            [id] UNIQUEIDENTIFIER NOT NULL,
            [phone] NVARCHAR(30) NOT NULL,
            [purpose] NVARCHAR(30) NOT NULL,
            [codeHash] NVARCHAR(255) NOT NULL,
            [expiresAt] DATETIME2 NOT NULL,
            [consumedAt] DATETIME2 NULL,
            [attempts] INT NOT NULL
                CONSTRAINT [DF_PhoneOtp_attempts] DEFAULT (0),
            [createdAt] DATETIME2 NOT NULL
                CONSTRAINT [DF_PhoneOtp_createdAt]
                DEFAULT (SYSUTCDATETIME()),

            CONSTRAINT [PK_PhoneOtp]
                PRIMARY KEY ([id]),

            CONSTRAINT [CK_PhoneOtp_attempts]
                CHECK ([attempts] >= 0)
        );
    END;

    IF NOT EXISTS
    (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'IX_PhoneOtp_phone_purpose_createdAt'
          AND object_id = OBJECT_ID(N'dbo.PhoneOtp')
    )
    BEGIN
        CREATE INDEX [IX_PhoneOtp_phone_purpose_createdAt]
        ON [dbo].[PhoneOtp]
        (
            [phone],
            [purpose],
            [createdAt]
        );
    END;

    IF NOT EXISTS
    (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'IX_PhoneOtp_expiresAt'
          AND object_id = OBJECT_ID(N'dbo.PhoneOtp')
    )
    BEGIN
        CREATE INDEX [IX_PhoneOtp_expiresAt]
        ON [dbo].[PhoneOtp] ([expiresAt]);
    END;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    THROW;
END CATCH;