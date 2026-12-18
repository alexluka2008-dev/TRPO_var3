INSERT INTO banya.room_statuses (code, title, sort_order) VALUES
('AVAILABLE', 'Доступно', 1),
('MAINTENANCE', 'На обслуживании', 2),
('CLOSED', 'Закрыто', 3)
ON CONFLICT (code) DO NOTHING;

INSERT INTO banya.rooms (id, name, type, price_per_hour, capacity, status_code, description) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01', 'Русская баня «Дубовая»', 'BANYA', 60.00, 8, 'AVAILABLE', 'Традиционная парная на дровах с купелью и комнатой отдыха'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02', 'Финская сауна «Скандинавия»', 'SAUNA', 50.00, 6, 'AVAILABLE', 'Сухая финская парная с панорамным окном и душевой зоной'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa03', 'VIP-баня «Кедровая»', 'BANYA', 95.00, 12, 'MAINTENANCE', 'Просторная парная из алтайского кедра с бассейном и бильярдом'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa04', 'Хамам «Восточный»', 'SAUNA', 75.00, 6, 'AVAILABLE', 'Турецкая парная с мраморным лежаком и ароматерапией')
ON CONFLICT (id) DO NOTHING;

INSERT INTO banya.additional_services (id, name, price, is_active) VALUES
('cccccccc-cccc-4ccc-8ccc-cccccccccc01', 'Веник дубовый', 15.00, TRUE),
('cccccccc-cccc-4ccc-8ccc-cccccccccc02', 'Комплект полотенец и простыня', 8.00, TRUE),
('cccccccc-cccc-4ccc-8ccc-cccccccccc03', 'Травяной чай в самоваре (2 л)', 12.00, TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO banya.accounts (id, email, password_hash, full_name, phone, role, email_confirmed, is_logged_in, is_blocked) VALUES
('11111111-1111-4111-8111-111111111101', 'admin@banya.example', 'Admin12345!', 'Соколов Дмитрий Владимирович', '+375291112233', 'ADMIN', TRUE, TRUE, FALSE),
('22222222-2222-4222-8222-222222222201', 'operator@banya.example', 'Oper12345!', 'Ковалёва Елена Сергеевна', '+375292223344', 'OPERATOR', TRUE, TRUE, FALSE),
('44444444-4444-4444-8444-444444444401', 'ivanov@banya.example', 'User12345!', 'Иванов Иван Иванович', '+375293334455', 'USER', TRUE, TRUE, FALSE),
('44444444-4444-4444-8444-444444444402', 'petrova@banya.example', 'User12345!', 'Петрова Анна Олеговна', '+375294445566', 'USER', TRUE, FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO banya.bookings (id, room_id, user_id, booking_date, start_time, duration_hours, guests_count, status_code, total_price) VALUES
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01', '44444444-4444-4444-8444-444444444401', '2026-12-10', '18:00:00', 3, 6, 'COMPLETED', 222.00),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02', '44444444-4444-4444-8444-444444444402', '2026-12-15', '15:00:00', 2, 4, 'CONFIRMED', 116.00),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01', '44444444-4444-4444-8444-444444444401', '2026-12-16', '19:00:00', 2, 5, 'PENDING', 135.00)
ON CONFLICT (id) DO NOTHING;

INSERT INTO banya.booking_services (id, booking_id, service_id, quantity, price_at_booking) VALUES
('dddddddd-dddd-4ddd-8ddd-dddddddddd01', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01', 'cccccccc-cccc-4ccc-8ccc-cccccccccc01', 2, 15.00),
('dddddddd-dddd-4ddd-8ddd-dddddddddd02', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01', 'cccccccc-cccc-4ccc-8ccc-cccccccccc03', 1, 12.00),
('dddddddd-dddd-4ddd-8ddd-dddddddddd03', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02', 'cccccccc-cccc-4ccc-8ccc-cccccccccc02', 2, 8.00),
('dddddddd-dddd-4ddd-8ddd-dddddddddd04', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03', 'cccccccc-cccc-4ccc-8ccc-cccccccccc01', 1, 15.00)
ON CONFLICT (id) DO NOTHING;
