IF DB_ID(N'BanyaSaunaDB') IS NULL
BEGIN
    CREATE DATABASE BanyaSaunaDB;
END
GO

USE BanyaSaunaDB;
GO

IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'banya')
BEGIN
    EXEC('CREATE SCHEMA banya');
END
GO

-- Удаление таблиц при повторном развертывании (в порядке зависимостей)
IF OBJECT_ID(N'banya.booking_services', N'U') IS NOT NULL DROP TABLE banya.booking_services;
IF OBJECT_ID(N'banya.bookings', N'U') IS NOT NULL DROP TABLE banya.bookings;
IF OBJECT_ID(N'banya.additional_services', N'U') IS NOT NULL DROP TABLE banya.additional_services;
IF OBJECT_ID(N'banya.rooms', N'U') IS NOT NULL DROP TABLE banya.rooms;
IF OBJECT_ID(N'banya.room_statuses', N'U') IS NOT NULL DROP TABLE banya.room_statuses;
IF OBJECT_ID(N'banya.accounts', N'U') IS NOT NULL DROP TABLE banya.accounts;
GO

-- 1. Справочник статусов помещений
CREATE TABLE banya.room_statuses (
    code VARCHAR(32) NOT NULL PRIMARY KEY,
    title NVARCHAR(100) NOT NULL UNIQUE,
    sort_order SMALLINT NOT NULL UNIQUE
);
GO

-- 2. Банные помещения (бани и сауны)
CREATE TABLE banya.rooms (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    name NVARCHAR(200) NOT NULL,
    type VARCHAR(16) NOT NULL CHECK (type IN ('BANYA', 'SAUNA')),
    price_per_hour DECIMAL(10, 2) NOT NULL CHECK (price_per_hour > 0),
    capacity SMALLINT NOT NULL CHECK (capacity > 0),
    status_code VARCHAR(32) NOT NULL REFERENCES banya.room_statuses(code),
    description NVARCHAR(MAX) NULL,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 3. Учётные записи пользователей, операторов и администраторов
CREATE TABLE banya.accounts (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    email VARCHAR(320) NOT NULL UNIQUE,
    password_hash NVARCHAR(255) NOT NULL,
    full_name NVARCHAR(200) NOT NULL,
    phone VARCHAR(20) NULL,
    role VARCHAR(16) NOT NULL CHECK (role IN ('USER', 'OPERATOR', 'ADMIN')),
    email_confirmed BIT NOT NULL DEFAULT 0,
    is_logged_in BIT NOT NULL DEFAULT 0,
    is_blocked BIT NOT NULL DEFAULT 0,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 4. Бронирования помещений
CREATE TABLE banya.bookings (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    room_id UNIQUEIDENTIFIER NOT NULL REFERENCES banya.rooms(id),
    user_id UNIQUEIDENTIFIER NOT NULL REFERENCES banya.accounts(id),
    booking_date DATE NOT NULL,
    start_time TIME(0) NOT NULL,
    duration_hours SMALLINT NOT NULL CHECK (duration_hours BETWEEN 1 AND 24),
    guests_count SMALLINT NOT NULL CHECK (guests_count > 0),
    status_code VARCHAR(32) NOT NULL CHECK (status_code IN ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED')),
    total_price DECIMAL(10, 2) NOT NULL CHECK (total_price >= 0),
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 5. Справочник дополнительных услуг
CREATE TABLE banya.additional_services (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    name NVARCHAR(150) NOT NULL UNIQUE,
    price DECIMAL(10, 2) NOT NULL CHECK (price >= 0),
    is_active BIT NOT NULL DEFAULT 1,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 6. Позиции дополнительных услуг в составе бронирования
CREATE TABLE banya.booking_services (
    id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
    booking_id UNIQUEIDENTIFIER NOT NULL REFERENCES banya.bookings(id) ON DELETE CASCADE,
    service_id UNIQUEIDENTIFIER NOT NULL REFERENCES banya.additional_services(id),
    quantity SMALLINT NOT NULL CHECK (quantity > 0),
    price_at_booking DECIMAL(10, 2) NOT NULL CHECK (price_at_booking >= 0)
);
GO
