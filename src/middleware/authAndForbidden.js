const { sql, getPool } = require('../config/db');
const { ApiError } = require('./errorHandler');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Загружает текущего пользователя, если передан X-User-Id
async function attachUser(req, res, next) {
  try {
    const userId = req.header('X-User-Id');
    if (!userId) {
      req.user = null;
      return next();
    }

    if (!UUID_REGEX.test(userId)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Некорректный формат заголовка X-User-Id');
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, userId)
      .query('SELECT id, email, full_name, phone, role, email_confirmed, is_logged_in, is_blocked FROM banya.accounts WHERE id = @id');

    req.user = result.recordset[0] || null;
    return next();
  } catch (err) {
    return next(err);
  }
}

// Требует активную авторизованную учётную запись
function requireAuth(req, res, next) {
  if (!req.user || !req.user.is_logged_in) {
    return next(new ApiError(401, 'UNAUTHORIZED', 'Требуется авторизация (заголовок X-User-Id)'));
  }
  if (req.user.is_blocked) {
    return next(new ApiError(403, 'ACCOUNT_BLOCKED', 'Учётная запись заблокирована администратором'));
  }
  if (!req.user.email_confirmed) {
    return next(new ApiError(403, 'EMAIL_NOT_CONFIRMED', 'Необходимо подтвердить email'));
  }
  return next();
}

// Запрещает вызов публичных auth-методов, если пользователь уже вошёл (403 ALREADY_AUTHENTICATED)
function forbidIfAuthenticated(req, res, next) {
  if (req.user && req.user.is_logged_in) {
    return next(new ApiError(403, 'ALREADY_AUTHENTICATED', 'Действие недоступно для уже авторизованной учётной записи'));
  }
  return next();
}

// Обязательный middleware 403 FORBIDDEN по списку разрешённых ролей
function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !req.user.is_logged_in) {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Требуется авторизация'));
    }
    if (req.user.is_blocked) {
      return next(new ApiError(403, 'ACCOUNT_BLOCKED', 'Учётная запись заблокирована администратором'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(
          403,
          'FORBIDDEN',
          'Доступ запрещён для роли ' + req.user.role + '. Требуется одна из ролей: ' + allowedRoles.join(', ')
        )
      );
    }
    return next();
  };
}

module.exports = {
  UUID_REGEX,
  attachUser,
  requireAuth,
  forbidIfAuthenticated,
  requireRoles
};
