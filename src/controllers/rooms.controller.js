const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { UUID_REGEX } = require('../middleware/authAndForbidden');

const VALID_TYPES = ['BANYA', 'SAUNA'];
const VALID_STATUSES = ['AVAILABLE', 'MAINTENANCE', 'CLOSED'];

async function getRooms(req, res, next) {
  try {
    const { type, minCapacity, maxPrice, status } = req.query;
    const pool = await getPool();
    const request = pool.request();
    const conditions = [];

    if (type !== undefined) {
      if (!VALID_TYPES.includes(type)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Параметр type должен быть BANYA или SAUNA');
      }
      conditions.push('type = @type');
      request.input('type', sql.VarChar(16), type);
    }

    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Недопустимое значение status');
      }
      conditions.push('status_code = @status');
      request.input('status', sql.VarChar(32), status);
    }

    if (minCapacity !== undefined) {
      const cap = Number(minCapacity);
      if (!Number.isInteger(cap) || cap <= 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'minCapacity должен быть целым числом > 0');
      }
      conditions.push('capacity >= @minCapacity');
      request.input('minCapacity', sql.SmallInt, cap);
    }

    if (maxPrice !== undefined) {
      const price = Number(maxPrice);
      if (Number.isNaN(price) || price <= 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'maxPrice должен быть числом > 0');
      }
      conditions.push('price_per_hour <= @maxPrice');
      request.input('maxPrice', sql.Decimal(10, 2), price);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await request.query(`
      SELECT id, name, type, price_per_hour, capacity, status_code
      FROM banya.rooms
      ${whereClause}
      ORDER BY name
    `);

    const data = result.recordset.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      pricePerHour: Number(r.price_per_hour),
      capacity: r.capacity,
      statusCode: r.status_code
    }));

    return res.status(200).json({ data });
  } catch (err) {
    return next(err);
  }
}

async function getRoomById(req, res, next) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID помещения');
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query('SELECT id, name, type, price_per_hour, capacity, status_code, description FROM banya.rooms WHERE id = @id');

    const r = result.recordset[0];
    if (!r) {
      return res.status(200).json({ data: {} });
    }

    return res.status(200).json({
      data: {
        id: r.id,
        name: r.name,
        type: r.type,
        pricePerHour: Number(r.price_per_hour),
        capacity: r.capacity,
        statusCode: r.status_code,
        description: r.description
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function getRoomSlots(req, res, next) {
  try {
    const { id } = req.params;
    const { date } = req.query;

    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID помещения');
    }
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Параметр date обязателен в формате YYYY-MM-DD');
    }

    const pool = await getPool();
    const roomRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query('SELECT id, status_code FROM banya.rooms WHERE id = @id');

    const room = roomRes.recordset[0];
    if (!room) {
      throw new ApiError(404, 'ROOM_NOT_FOUND', 'Помещение с указанным UUID не найдено');
    }

    const bookingsRes = await pool
      .request()
      .input('room_id', sql.UniqueIdentifier, id)
      .input('booking_date', sql.Date, date)
      .query(`
        SELECT DATEPART(HOUR, start_time) AS start_hour, duration_hours
        FROM banya.bookings
        WHERE room_id = @room_id
          AND booking_date = @booking_date
          AND status_code IN ('PENDING', 'CONFIRMED')
      `);

    const occupiedHours = new Set();
    for (const b of bookingsRes.recordset) {
      for (let h = b.start_hour; h < b.start_hour + b.duration_hours; h++) {
        occupiedHours.add(h);
      }
    }

    const slots = [];
    for (let hour = 9; hour < 23; hour++) {
      const startTime = `${String(hour).padStart(2, '0')}:00`;
      const endTime = `${String(hour + 1).padStart(2, '0')}:00`;
      const isAvailable = room.status_code === 'AVAILABLE' && !occupiedHours.has(hour);
      slots.push({ startTime, endTime, isAvailable });
    }

    return res.status(200).json({
      data: {
        roomId: id,
        date,
        slots
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function createRoom(req, res, next) {
  try {
    const { name, type, pricePerHour, capacity, statusCode, description } = req.body || {};

    if (!name || typeof name !== 'string' || name.trim().length === 0 || name.trim().length > 200) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле name обязательно (до 200 символов)');
    }
    if (!VALID_TYPES.includes(type)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле type должно быть BANYA или SAUNA');
    }
    if (typeof pricePerHour !== 'number' || pricePerHour <= 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле pricePerHour должно быть числом > 0');
    }
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле capacity должно быть целым числом > 0');
    }
    if (!VALID_STATUSES.includes(statusCode)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректное значение statusCode');
    }

    const pool = await getPool();
    const inserted = await pool
      .request()
      .input('name', sql.NVarChar(200), name.trim())
      .input('type', sql.VarChar(16), type)
      .input('price_per_hour', sql.Decimal(10, 2), pricePerHour)
      .input('capacity', sql.SmallInt, capacity)
      .input('status_code', sql.VarChar(32), statusCode)
      .input('description', sql.NVarChar(sql.MAX), description || null)
      .query(`
        INSERT INTO banya.rooms (name, type, price_per_hour, capacity, status_code, description)
        OUTPUT INSERTED.id, INSERTED.name, INSERTED.status_code
        VALUES (@name, @type, @price_per_hour, @capacity, @status_code, @description)
      `);

    const row = inserted.recordset[0];
    return res.status(201).json({
      data: {
        id: row.id,
        name: row.name,
        statusCode: row.status_code
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateRoom(req, res, next) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID помещения');
    }

    const { name, type, pricePerHour, capacity, statusCode, description } = req.body || {};

    // Оператор может менять только statusCode (403 FORBIDDEN при попытке менять другие поля)
    if (req.user.role === 'OPERATOR') {
      if (name !== undefined || type !== undefined || pricePerHour !== undefined || capacity !== undefined || description !== undefined) {
        throw new ApiError(403, 'FORBIDDEN', 'Оператор может изменять только статус помещения (statusCode)');
      }
    }

    const pool = await getPool();
    const existingRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query('SELECT * FROM banya.rooms WHERE id = @id');

    const existing = existingRes.recordset[0];
    if (!existing) {
      throw new ApiError(404, 'ROOM_NOT_FOUND', 'Помещение не найдено');
    }

    if (statusCode !== undefined && !VALID_STATUSES.includes(statusCode)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректное значение statusCode');
    }
    if (type !== undefined && !VALID_TYPES.includes(type)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректное значение type');
    }
    if (pricePerHour !== undefined && (typeof pricePerHour !== 'number' || pricePerHour <= 0)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'pricePerHour должен быть > 0');
    }
    if (capacity !== undefined && (!Number.isInteger(capacity) || capacity <= 0)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'capacity должен быть целым числом > 0');
    }

    const updated = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .input('name', sql.NVarChar(200), name !== undefined ? name.trim() : existing.name)
      .input('type', sql.VarChar(16), type !== undefined ? type : existing.type)
      .input('price_per_hour', sql.Decimal(10, 2), pricePerHour !== undefined ? pricePerHour : existing.price_per_hour)
      .input('capacity', sql.SmallInt, capacity !== undefined ? capacity : existing.capacity)
      .input('status_code', sql.VarChar(32), statusCode !== undefined ? statusCode : existing.status_code)
      .input('description', sql.NVarChar(sql.MAX), description !== undefined ? description : existing.description)
      .query(`
        UPDATE banya.rooms
        SET name = @name, type = @type, price_per_hour = @price_per_hour,
            capacity = @capacity, status_code = @status_code, description = @description,
            updated_at = SYSUTCDATETIME()
        OUTPUT INSERTED.id, INSERTED.name, INSERTED.status_code
        WHERE id = @id
      `);

    const row = updated.recordset[0];
    return res.status(200).json({
      data: {
        id: row.id,
        name: row.name,
        statusCode: row.status_code
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteRoom(req, res, next) {
try {
const { id } = req.params;
if (!UUID_REGEX.test(id)) {
throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID помещения');
}
const pool = await getPool();
const roomRes = await pool
.request()
.input('id', sql.UniqueIdentifier, id)
.query('SELECT id FROM banya.rooms WHERE id = @id');
if (roomRes.recordset.length === 0) {
throw new ApiError(404, 'ROOM_NOT_FOUND', 'Помещение не найдено');
}
const activeRes = await pool
.request()
.input('room_id', sql.UniqueIdentifier, id)
.query("SELECT id FROM banya.bookings WHERE room_id = @room_id AND status_code IN ('PENDING', 'CONFIRMED')");
if (activeRes.recordset.length > 0) {
throw new ApiError(409, 'ROOM_HAS_ACTIVE_BOOKINGS', 'Невозможно удалить помещение с активными бронированиями');
}
await pool.request().input('id', sql.UniqueIdentifier, id).query('DELETE FROM banya.rooms WHERE id = @id');
return res.status(200).json({ data: { deleted: true } });
} catch (err) {
return next(err);
}
}
module.exports = { getRooms, getRoomById, getRoomSlots, createRoom, updateRoom, deleteRoom };