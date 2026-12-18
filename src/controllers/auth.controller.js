const { sql, getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASS_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поля email и password обязательны');
    }

    const normEmail = email.trim().toLowerCase();
    const pool = await getPool();
    const result = await pool
      .request()
      .input('email', sql.VarChar(320), normEmail)
      .query('SELECT * FROM banya.accounts WHERE email = @email');

    const user = result.recordset[0];
    if (!user || user.password_hash !== password) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль');
    }
    if (user.is_blocked) {
      throw new ApiError(403, 'ACCOUNT_BLOCKED', 'Учётная запись заблокирована администратором');
    }
    if (!user.email_confirmed) {
      throw new ApiError(403, 'EMAIL_NOT_CONFIRMED', 'Email не подтверждён');
    }

    await pool
      .request()
      .input('id', sql.UniqueIdentifier, user.id)
      .query('UPDATE banya.accounts SET is_logged_in = 1, updated_at = SYSUTCDATETIME() WHERE id = @id');

    return res.status(200).json({
      data: {
        userId: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function register(req, res, next) {
  try {
    const { email, password, fullName, phone } = req.body || {};
    if (!email || typeof email !== 'string' || !EMAIL_RE.test(email.trim()) || email.trim().length > 320) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный email');
    }
    if (!password || typeof password !== 'string' || !PASS_RE.test(password)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Пароль должен содержать от 8 до 128 символов, минимум одну букву и одну цифру');
    }
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length === 0 || fullName.trim().length > 200) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле fullName обязательно (до 200 символов)');
    }
    if (phone !== undefined && phone !== null && (typeof phone !== 'string' || phone.length > 20)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Поле phone не должно превышать 20 символов');
    }

    const normEmail = email.trim().toLowerCase();
    const pool = await getPool();

    const exists = await pool
      .request()
      .input('email', sql.VarChar(320), normEmail)
      .query('SELECT id FROM banya.accounts WHERE email = @email');

    if (exists.recordset.length > 0) {
      throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Учётная запись с таким email уже существует');
    }

    const inserted = await pool
      .request()
      .input('email', sql.VarChar(320), normEmail)
      .input('password_hash', sql.NVarChar(255), password)
      .input('full_name', sql.NVarChar(200), fullName.trim())
      .input('phone', sql.VarChar(20), phone ? phone.trim() : null)
      .query(`
        INSERT INTO banya.accounts (email, password_hash, full_name, phone, role, email_confirmed, is_logged_in, is_blocked)
        OUTPUT INSERTED.id, INSERTED.email, INSERTED.email_confirmed
        VALUES (@email, @password_hash, @full_name, @phone, 'USER', 0, 0, 0)
      `);

    const row = inserted.recordset[0];
    return res.status(201).json({
      data: {
        userId: row.id,
        email: row.email,
        emailConfirmed: Boolean(row.email_confirmed)
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function confirmEmail(req, res, next) {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный email');
    }

    const normEmail = email.trim().toLowerCase();
    const pool = await getPool();
    const result = await pool
      .request()
      .input('email', sql.VarChar(320), normEmail)
      .query('SELECT id, email_confirmed FROM banya.accounts WHERE email = @email');

    const user = result.recordset[0];
    if (!user) {
      throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Учётная запись с указанным email не найдена');
    }
    if (user.email_confirmed) {
      throw new ApiError(409, 'EMAIL_ALREADY_CONFIRMED', 'Email уже подтверждён');
    }

    await pool
      .request()
      .input('id', sql.UniqueIdentifier, user.id)
      .query('UPDATE banya.accounts SET email_confirmed = 1, updated_at = SYSUTCDATETIME() WHERE id = @id');

    return res.status(200).json({ data: { confirmed: true } });
  } catch (err) {
    return next(err);
  }
}

async function passwordReset(req, res, next) {
  try {
    const { email, newPassword } = req.body || {};
    if (!email || typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный email');
    }
    if (!newPassword || typeof newPassword !== 'string' || !PASS_RE.test(newPassword)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Новый пароль должен содержать от 8 до 128 символов, букву и цифру');
    }

    const normEmail = email.trim().toLowerCase();
    const pool = await getPool();
    const result = await pool
      .request()
      .input('email', sql.VarChar(320), normEmail)
      .query('SELECT id, email_confirmed FROM banya.accounts WHERE email = @email');

    const user = result.recordset[0];
    if (!user) {
      throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Учётная запись не найдена');
    }
    if (!user.email_confirmed) {
      throw new ApiError(403, 'EMAIL_NOT_CONFIRMED', 'Сначала подтвердите email');
    }

    await pool
      .request()
      .input('id', sql.UniqueIdentifier, user.id)
      .input('password_hash', sql.NVarChar(255), newPassword)
      .query('UPDATE banya.accounts SET password_hash = @password_hash, updated_at = SYSUTCDATETIME() WHERE id = @id');

    return res.status(200).json({ data: { reset: true } });
  } catch (err) {
    return next(err);
  }
}

async function getAccount(req, res) {
  return res.status(200).json({
    data: {
      id: req.user.id,
      email: req.user.email,
      fullName: req.user.full_name,
      phone: req.user.phone,
      role: req.user.role
    }
  });
}

async function logout(req, res, next) {
  try {
    const pool = await getPool();
    await pool
      .request()
      .input('id', sql.UniqueIdentifier, req.user.id)
      .query('UPDATE banya.accounts SET is_logged_in = 0, updated_at = SYSUTCDATETIME() WHERE id = @id');

    return res.status(200).json({ data: { loggedOut: true } });
  } catch (err) {
    return next(err);
  }
}

module.exports = { login, register, confirmEmail, passwordReset, getAccount, logout };
