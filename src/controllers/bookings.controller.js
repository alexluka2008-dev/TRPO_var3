const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { UUID_REGEX } = require('../middleware/authAndForbidden');

const VALID_BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED'];

function parseStartHour(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const m = timeStr.match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min !== 0) return null;
  return h;
}

async function checkRoomAvailability(pool, roomId, dateStr, startHour, durationHours, excludeBookingId = null) {
  const req = pool
    .request()
    .input('room_id', sql.UniqueIdentifier, roomId)
    .input('booking_date', sql.Date, dateStr);

  let query =
    "SELECT id, DATEPART(HOUR, start_time) AS start_hour, duration_hours " +
    "FROM banya.bookings " +
    "WHERE room_id = @room_id AND booking_date = @booking_date AND status_code IN ('PENDING', 'CONFIRMED')";

  if (excludeBookingId) {
    req.input('exclude_id', sql.UniqueIdentifier, excludeBookingId);
    query += ' AND id <> @exclude_id';
  }

  const res = await req.query(query);
  const newEnd = startHour + durationHours;

  for (const b of res.recordset) {
    const existingStart = b.start_hour;
    const existingEnd = b.start_hour + b.duration_hours;
    if (startHour < existingEnd && newEnd > existingStart) {
      throw new ApiError(409, 'SLOT_ALREADY_BOOKED', 'Выбранный временной интервал пересекается с существующей бронью');
    }
  }
}

async function getBookings(req, res, next) {
  try {
    const { status, date, roomId } = req.query;
    const pool = await getPool();
    const request = pool.request();
    const conditions = [];

    if (req.user.role === 'USER') {
      conditions.push('b.user_id = @current_user_id');
      request.input('current_user_id', sql.UniqueIdentifier, req.user.id);
    }

    if (status !== undefined) {
      if (!VALID_BOOKING_STATUSES.includes(status)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Недопустимый статус бронирования');
      }
      conditions.push('b.status_code = @status');
      request.input('status', sql.VarChar(32), status);
    }

    if (date !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат даты (YYYY-MM-DD)');
      }
      conditions.push('b.booking_date = @date');
      request.input('date', sql.Date, date);
    }

    if (roomId !== undefined) {
      if (!UUID_REGEX.test(roomId)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат roomId');
      }
      conditions.push('b.room_id = @room_id');
      request.input('room_id', sql.UniqueIdentifier, roomId);
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
    const result = await request.query(
      'SELECT b.id, b.room_id, r.name AS room_name, ' +
      'CONVERT(VARCHAR(10), b.booking_date, 23) AS booking_date, ' +
      'LEFT(CONVERT(VARCHAR(8), b.start_time, 108), 5) AS start_time, ' +
      'b.duration_hours, b.guests_count, b.status_code, b.total_price ' +
      'FROM banya.bookings b ' +
      'JOIN banya.rooms r ON r.id = b.room_id ' +
      whereClause + ' ' +
      'ORDER BY b.booking_date DESC, b.start_time DESC'
    );

    const data = result.recordset.map((b) => ({
      id: b.id,
      roomId: b.room_id,
      roomName: b.room_name,
      bookingDate: b.booking_date,
      startTime: b.start_time,
      durationHours: b.duration_hours,
      guestsCount: b.guests_count,
      statusCode: b.status_code,
      totalPrice: Number(b.total_price)
    }));

    return res.status(200).json({ data });
  } catch (err) {
    return next(err);
  }
}

async function getBookingById(req, res, next) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID бронирования');
    }

    const pool = await getPool();
    const resBooking = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query(
        'SELECT id, room_id, user_id, ' +
        'CONVERT(VARCHAR(10), booking_date, 23) AS booking_date, ' +
        'LEFT(CONVERT(VARCHAR(8), start_time, 108), 5) AS start_time, ' +
        'duration_hours, guests_count, status_code, total_price ' +
        'FROM banya.bookings WHERE id = @id'
      );

    const b = resBooking.recordset[0];
    if (!b) {
      return res.status(200).json({ data: {} });
    }

    if (req.user.role === 'USER' && b.user_id.toLowerCase() !== req.user.id.toLowerCase()) {
      throw new ApiError(403, 'FORBIDDEN', 'Доступ к чужому бронированию запрещён');
    }

    const resSrv = await pool
      .request()
      .input('booking_id', sql.UniqueIdentifier, id)
      .query(
        'SELECT bs.service_id, s.name AS service_name, bs.quantity, bs.price_at_booking ' +
        'FROM banya.booking_services bs ' +
        'JOIN banya.additional_services s ON s.id = bs.service_id ' +
        'WHERE bs.booking_id = @booking_id'
      );

    return res.status(200).json({
      data: {
        id: b.id,
        roomId: b.room_id,
        userId: b.user_id,
        bookingDate: b.booking_date,
        startTime: b.start_time,
        durationHours: b.duration_hours,
        guestsCount: b.guests_count,
        statusCode: b.status_code,
        totalPrice: Number(b.total_price),
        services: resSrv.recordset.map((s) => ({
          serviceId: s.service_id,
          serviceName: s.service_name,
          quantity: s.quantity,
          priceAtBooking: Number(s.price_at_booking)
        }))
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function createBooking(req, res, next) {
  try {
    const { roomId, userId, bookingDate, startTime, durationHours, guestsCount, services } = req.body || {};

    if (!roomId || !UUID_REGEX.test(roomId)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле roomId обязательно (UUID)');
    }
    if (!bookingDate || !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле bookingDate обязательно (YYYY-MM-DD)');
    }
    const startHour = parseStartHour(startTime);
    if (startHour === null || startHour < 9 || startHour >= 23) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле startTime должно быть в формате HH:00 (с 09:00 до 22:00)');
    }
    if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 24) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле durationHours должно быть целым числом от 1 до 24');
    }
    if (!Number.isInteger(guestsCount) || guestsCount <= 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле guestsCount должно быть целым числом > 0');
    }

    let targetUserId = req.user.id;
    if (userId !== undefined) {
      if (req.user.role === 'USER' && userId.toLowerCase() !== req.user.id.toLowerCase()) {
        throw new ApiError(403, 'FORBIDDEN', 'Пользователь может оформлять бронирование только на своё имя');
      }
      if (!UUID_REGEX.test(userId)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный UUID клиента');
      }
      targetUserId = userId;
    }

    const pool = await getPool();
    const roomRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, roomId)
      .query('SELECT id, price_per_hour, capacity, status_code FROM banya.rooms WHERE id = @id');

    const room = roomRes.recordset[0];
    if (!room) {
      throw new ApiError(404, 'ROOM_NOT_FOUND', 'Помещение не найдено');
    }
    if (room.status_code !== 'AVAILABLE') {
      throw new ApiError(409, 'ROOM_UNAVAILABLE', 'Выбранное помещение недоступно для бронирования');
    }
    if (guestsCount > room.capacity) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Количество гостей превышает вместимость помещения (' + room.capacity + ' чел.)');
    }

    await checkRoomAvailability(pool, roomId, bookingDate, startHour, durationHours);

    let totalPrice = Number(room.price_per_hour) * durationHours;
    const preparedServices = [];

    if (Array.isArray(services) && services.length > 0) {
      for (const item of services) {
        if (!item.serviceId || !UUID_REGEX.test(item.serviceId) || !Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат элемента в массиве services');
        }
        const srvRes = await pool
          .request()
          .input('id', sql.UniqueIdentifier, item.serviceId)
          .query('SELECT id, price, is_active FROM banya.additional_services WHERE id = @id');

        const srv = srvRes.recordset[0];
        if (!srv || !srv.is_active) {
          throw new ApiError(404, 'SERVICE_NOT_FOUND', 'Дополнительная услуга ' + item.serviceId + ' не найдена');
        }
        const priceAtBooking = Number(srv.price);
        totalPrice += priceAtBooking * item.quantity;
        preparedServices.push({ serviceId: srv.id, quantity: item.quantity, priceAtBooking });
      }
    }

    const startTimeStr = String(startHour).padStart(2, '0') + ':00:00';
    const inserted = await pool
      .request()
      .input('room_id', sql.UniqueIdentifier, roomId)
      .input('user_id', sql.UniqueIdentifier, targetUserId)
      .input('booking_date', sql.Date, bookingDate)
      .input('start_time', sql.VarChar(8), startTimeStr)
      .input('duration_hours', sql.SmallInt, durationHours)
      .input('guests_count', sql.SmallInt, guestsCount)
      .input('total_price', sql.Decimal(10, 2), totalPrice)
      .query(
        'INSERT INTO banya.bookings (room_id, user_id, booking_date, start_time, duration_hours, guests_count, status_code, total_price) ' +
        'OUTPUT INSERTED.id, INSERTED.status_code, INSERTED.total_price ' +
"VALUES (@room_id, @user_id, @booking_date, CAST(@start_time AS TIME(0)), @duration_hours, @guests_count, 'PENDING', @total_price)"
);
const created = inserted.recordset[0];
for (const s of preparedServices) {
await pool
.request()
.input('booking_id', sql.UniqueIdentifier, created.id)
.input('service_id', sql.UniqueIdentifier, s.serviceId)
.input('quantity', sql.SmallInt, s.quantity)
.input('price_at_booking', sql.Decimal(10, 2), s.priceAtBooking)
.query('INSERT INTO banya.booking_services (booking_id, service_id, quantity, price_at_booking) VALUES (@booking_id, @service_id, @quantity, @price_at_booking)');
}
return res.status(201).json({
data: {
id: created.id,
statusCode: created.status_code,
totalPrice: Number(created.total_price)
}
});
} catch (err) {
return next(err);
}
}
async function updateBooking(req, res, next) {
try {
const { id } = req.params;
if (!UUID_REGEX.test(id)) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID бронирования');
}
const { bookingDate, startTime, durationHours, guestsCount, statusCode } = req.body || {};
const pool = await getPool();
const existingRes = await pool
.request()
.input('id', sql.UniqueIdentifier, id)
.query(
'SELECT b.*, r.price_per_hour, r.capacity, ' +
'CONVERT(VARCHAR(10), b.booking_date, 23) AS date_str, ' +
'DATEPART(HOUR, b.start_time) AS start_hour ' +
'FROM banya.bookings b JOIN banya.rooms r ON r.id = b.room_id WHERE b.id = @id'
);
const existing = existingRes.recordset[0];
if (!existing) {
throw new ApiError(404, 'BOOKING_NOT_FOUND', 'Бронирование не найдено');
}
if (req.user.role === 'USER') {
if (existing.user_id.toLowerCase() !== req.user.id.toLowerCase()) {
throw new ApiError(403, 'FORBIDDEN', 'Редактирование чужого бронирования запрещено');
}
if (statusCode !== undefined && statusCode !== 'CANCELLED') {
throw new ApiError(403, 'FORBIDDEN', 'Пользователь может перевести своё бронирование только в статус CANCELLED');
}
}
if (statusCode !== undefined && !VALID_BOOKING_STATUSES.includes(statusCode)) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Недопустимый статус бронирования');
}
const nextDate = bookingDate !== undefined ? bookingDate : existing.date_str;
const nextStartHour = startTime !== undefined ? parseStartHour(startTime) : existing.start_hour;
const nextDuration = durationHours !== undefined ? durationHours : existing.duration_hours;
const nextGuests = guestsCount !== undefined ? guestsCount : existing.guests_count;
const nextStatus = statusCode !== undefined ? statusCode : existing.status_code;
if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректная дата');
}
if (nextStartHour === null || nextStartHour < 9 || nextStartHour >= 23) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректное время начала');
}
if (!Number.isInteger(nextDuration) || nextDuration < 1 || nextDuration > 24) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректная длительность');
}
if (!Number.isInteger(nextGuests) || nextGuests <= 0 || nextGuests > existing.capacity) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Количество гостей должно быть от 1 до ' + existing.capacity);
}
if (['PENDING', 'CONFIRMED'].includes(nextStatus)) {
await checkRoomAvailability(pool, existing.room_id, nextDate, nextStartHour, nextDuration, id);
}
const srvSumRes = await pool
.request()
.input('booking_id', sql.UniqueIdentifier, id)
.query('SELECT ISNULL(SUM(quantity * price_at_booking), 0) AS srv_total FROM banya.booking_services WHERE booking_id = @booking_id');
const totalPrice = Number(existing.price_per_hour) * nextDuration + Number(srvSumRes.recordset[0].srv_total);
const nextStartTimeStr = String(nextStartHour).padStart(2, '0') + ':00:00';
const updated = await pool
.request()
.input('id', sql.UniqueIdentifier, id)
.input('booking_date', sql.Date, nextDate)
.input('start_time', sql.VarChar(8), nextStartTimeStr)
.input('duration_hours', sql.SmallInt, nextDuration)
.input('guests_count', sql.SmallInt, nextGuests)
.input('status_code', sql.VarChar(32), nextStatus)
.input('total_price', sql.Decimal(10, 2), totalPrice)
.query(
'UPDATE banya.bookings SET booking_date = @booking_date, start_time = CAST(@start_time AS TIME(0)), ' +
'duration_hours = @duration_hours, guests_count = @guests_count, status_code = @status_code, ' +
'total_price = @total_price, updated_at = SYSUTCDATETIME() ' +
'OUTPUT INSERTED.id, INSERTED.status_code, INSERTED.total_price WHERE id = @id'
);
const row = updated.recordset[0];
return res.status(200).json({
data: {
id: row.id,
statusCode: row.status_code,
totalPrice: Number(row.total_price)
}
});
} catch (err) {
return next(err);
}
}
async function deleteBooking(req, res, next) {
try {
const { id } = req.params;
if (!UUID_REGEX.test(id)) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID бронирования');
}
const pool = await getPool();
const deleted = await pool
.request()
.input('id', sql.UniqueIdentifier, id)
.query('DELETE FROM banya.bookings OUTPUT DELETED.id WHERE id = @id');
if (deleted.recordset.length === 0) {
throw new ApiError(404, 'BOOKING_NOT_FOUND', 'Бронирование не найдено');
}
return res.status(200).json({ data: { deleted: true } });
} catch (err) {
return next(err);
}
}
module.exports = { getBookings, getBookingById, createBooking, updateBooking, deleteBooking };