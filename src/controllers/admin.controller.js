const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { UUID_REGEX } = require('../middleware/authAndForbidden');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASS_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

async function getUsers(req, res, next) {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT id, email, full_name, phone, is_blocked
      FROM banya.accounts
      WHERE role = 'USER'
      ORDER BY full_name
    `);

    return res.status(200).json({
      data: result.recordset.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        phone: u.phone,
        isBlocked: Boolean(u.is_blocked)
      }))
    });
  } catch (err) {
    return next(err);
  }
}

async function getUserById(req, res, next) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID пользователя');
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query("SELECT id, email, full_name, phone, is_blocked FROM banya.accounts WHERE id = @id AND role = 'USER'");

    const u = result.recordset[0];
    if (!u) {
      return res.status(200).json({ data: {} });
    }

    return res.status(200).json({
      data: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        phone: u.phone,
        isBlocked: Boolean(u.is_blocked)
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID пользователя');
    }

    const { fullName, phone, isBlocked } = req.body || {};

    if (req.user.role === 'OPERATOR' && isBlocked !== undefined) {
      throw new ApiError(403, 'FORBIDDEN', 'Оператор не может блокировать или разблокировать пользователей');
    }

    const pool = await getPool();
    const existingRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query("SELECT * FROM banya.accounts WHERE id = @id AND role = 'USER'");

    const existing = existingRes.recordset[0];
    if (!existing) {
      throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Пользователь не найден');
    }

    if (fullName !== undefined && (typeof fullName !== 'string' || fullName.trim().length === 0)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректное значение fullName');
    }
    if (isBlocked !== undefined && typeof isBlocked !== 'boolean') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле isBlocked должно быть boolean');
    }

    const updated = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .input('full_name', sql.NVarChar(200), fullName !== undefined ? fullName.trim() : existing.full_name)
      .input('phone', sql.VarChar(20), phone !== undefined ? phone : existing.phone)
      .input('is_blocked', sql.Bit, isBlocked !== undefined ? (isBlocked ? 1 : 0) : existing.is_blocked)
      .query(`
        UPDATE banya.accounts
        SET full_name = @full_name, phone = @phone, is_blocked = @is_blocked, updated_at = SYSUTCDATETIME()
        OUTPUT INSERTED.id, INSERTED.full_name, INSERTED.phone
        WHERE id = @id
      `);

    const row = updated.recordset[0];
    return res.status(200).json({
      data: {
        id: row.id,
        fullName: row.full_name,
        phone: row.phone
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function getOperators(req, res, next) {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT id, email, full_name, phone, is_blocked
      FROM banya.accounts
      WHERE role = 'OPERATOR'
      ORDER BY full_name
    `);

    return res.status(200).json({
      data: result.recordset.map((o) => ({
        id: o.id,
        email: o.email,
        fullName: o.full_name,
        phone: o.phone,
        isBlocked: Boolean(o.is_blocked)
      }))
    });
  } catch (err) {
    return next(err);
  }
}

async function getOperatorById(req, res, next) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID оператора');
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query("SELECT id, email, full_name, phone, is_blocked FROM banya.accounts WHERE id = @id AND role = 'OPERATOR'");

    const o = result.recordset[0];
    if (!o) {
      return res.status(200).json({ data: {} });
    }

    return res.status(200).json({
      data: {
        id: o.id,
        email: o.email,
        fullName: o.full_name,
        phone: o.phone,
        isBlocked: Boolean(o.is_blocked)
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function createOperator(req, res, next) {
  try {
    const { email, password, fullName, phone } = req.body || {};
    if (!email || typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный email');
    }
    if (!password || typeof password !== 'string' || !PASS_RE.test(password)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Пароль должен содержать от 8 до 128 символов, букву и цифру');
    }
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length === 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле fullName обязательно');
    }

    const normEmail = email.trim().toLowerCase();
    const pool = await getPool();

    const exists = await pool
      .request()
      .input('email', sql.VarChar(320), normEmail)
      .query('SELECT id FROM banya.accounts WHERE email = @email');

    if (exists.recordset.length > 0) {
      throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Email уже занят');
    }

    const inserted = await pool
      .request()
      .input('email', sql.VarChar(320), normEmail)
      .input('password_hash', sql.NVarChar(255), password)
      .input('full_name', sql.NVarChar(200), fullName.trim())
      .input('phone', sql.VarChar(20), phone ? phone.trim() : null)
      .query(`
        INSERT INTO banya.accounts (email, password_hash, full_name, phone, role, email_confirmed, is_logged_in, is_blocked)
        OUTPUT INSERTED.id, INSERTED.email, INSERTED.role
        VALUES (@email, @password_hash, @full_name, @phone, 'OPERATOR', 1, 0, 0)
      `);

    const row = inserted.recordset[0];
    return res.status(201).json({
      data: {
        id: row.id,
        email: row.email,
        role: row.role
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateOperator(req, res, next) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат UUID оператора');
    }

    const { fullName, email, phone, isBlocked } = req.body || {};
    const pool = await getPool();

    const existingRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query("SELECT * FROM banya.accounts WHERE id = @id AND role = 'OPERATOR'");

    const existing = existingRes.recordset[0];
    if (!existing) {
      throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Оператор не найден');
    }

    if (email !== undefined && (typeof email !== 'string' || !EMAIL_RE.test(email.trim()))) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный email');
    }
    if (isBlocked !== undefined && typeof isBlocked !== 'boolean') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле isBlocked должно быть boolean');
    }

    const updated = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .input('full_name', sql.NVarChar(200), fullName !== undefined ? fullName.trim() : existing.full_name)
      .input('email', sql.VarChar(320), email !== undefined ? email.trim().toLowerCase() : existing.email)
      .input('phone', sql.VarChar(20), phone !== undefined ? phone : existing.phone)
      .input('is_blocked', sql.Bit, isBlocked !== undefined ? (isBlocked ? 1 : 0) : existing.is_blocked)
      .query(`
        UPDATE banya.accounts
        SET full_name = @full_name, email = @email, phone = @phone, is_blocked = @is_blocked, updated_at = SYSUTCDATETIME()
        OUTPUT INSERTED.id, INSERTED.full_name, INSERTED.is_blocked
        WHERE id = @id
      `);

    const row = updated.recordset[0];
    return res.status(200).json({
      data: {
        id: row.id,
        fullName: row.full_name,
        isBlocked: Boolean(row.is_blocked)
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function getStatistics(req, res, next) {
  try {
    const { dateFrom, dateTo } = req.query;
    if (!dateFrom || !/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !dateTo || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Параметры dateFrom и dateTo обязательны в формате YYYY-MM-DD');
    }
    if (dateTo < dateFrom) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Дата окончания периода (dateTo) не может быть меньше dateFrom');
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('dateFrom', sql.Date, dateFrom)
      .input('dateTo', sql.Date, dateTo)
      .query(`
        SELECT r.id AS room_id,
               r.name AS room_name,
               COUNT(b.id) AS completed_bookings,
               ISNULL(SUM(b.duration_hours), 0) AS booked_hours,
               ISNULL(SUM(b.total_price), 0) AS revenue
FROM banya.rooms r
LEFT JOIN banya.bookings b
ON b.room_id = r.id
AND b.status_code = 'COMPLETED'
AND b.booking_date BETWEEN @dateFrom AND @dateTo
GROUP BY r.id, r.name
ORDER BY r.name
`);
let totalRevenue = 0;
let totalCompletedBookings = 0;
const byRooms = result.recordset.map((row) => {
const rev = Number(row.revenue);
const cnt = Number(row.completed_bookings);
totalRevenue += rev;
totalCompletedBookings += cnt;
return {
roomId: row.room_id,
roomName: row.room_name,
completedBookings: cnt,
bookedHours: Number(row.booked_hours),
revenue: rev
};
});
return res.status(200).json({
data: {
totalRevenue,
totalCompletedBookings,
byRooms
}
});
} catch (err) {
return next(err);
}
}
module.exports = {
getUsers,
getUserById,
updateUser,
getOperators,
getOperatorById,
createOperator,
updateOperator,
getStatistics
};