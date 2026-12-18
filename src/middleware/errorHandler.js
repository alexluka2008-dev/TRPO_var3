class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function errorHandler(err, req, res, next) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Некорректный формат JSON в теле запроса'
      }
    });
  }

  if (err instanceof ApiError) {
    const body = {
      error: {
        code: err.code,
        message: err.message
      }
    };
    if (err.details) {
      body.error.details = err.details;
    }
    return res.status(err.status).json(body);
  }

  console.error('[Server Error]', err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Внутренняя ошибка сервера'
    }
  });
}

module.exports = { ApiError, errorHandler };
