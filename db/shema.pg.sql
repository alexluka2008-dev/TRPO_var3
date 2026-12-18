CREATE SCHEMA IF NOT EXISTS banya;

CREATE TABLE IF NOT EXISTS banya.room_statuses (
    code VARCHAR(32) PRIMARY KEY,
    title VARCHAR(100) NOT NULL UNIQUE,
    sort_order SMALLINT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS banya.rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    type VARCHAR(16) NOT NULL CHECK (type IN ('BANYA', 'SAUNA')),
    price_per_hour NUMERIC(10, 2) NOT NULL CHECK (price_per_hour > 0),
    capacity SMALLINT NOT NULL CHECK (capacity > 0),
    status_code VARCHAR(32) NOT NULL REFERENCES banya.room_statuses(code),
    description TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS banya.accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(320) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(200) NOT NULL,
    phone VARCHAR(20) NULL,
    role VARCHAR(16) NOT NULL CHECK (role IN ('USER', 'OPERATOR', 'ADMIN')),
    email_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    is_logged_in BOOLEAN NOT NULL DEFAULT FALSE,
    is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS banya.bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES banya.rooms(id),
    user_id UUID NOT NULL REFERENCES banya.accounts(id),
    booking_date DATE NOT NULL,
    start_time TIME(0) NOT NULL,
    duration_hours SMALLINT NOT NULL CHECK (duration_hours BETWEEN 1 AND 24),
    guests_count SMALLINT NOT NULL CHECK (guests_count > 0),
    status_code VARCHAR(32) NOT NULL CHECK (status_code IN ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED')),
    total_price NUMERIC(10, 2) NOT NULL CHECK (total_price >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS banya.additional_services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL UNIQUE,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS banya.booking_services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES banya.bookings(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES banya.additional_services(id),
    quantity SMALLINT NOT NULL CHECK (quantity > 0),
    price_at_booking NUMERIC(10, 2) NOT NULL CHECK (price_at_booking >= 0)
);
