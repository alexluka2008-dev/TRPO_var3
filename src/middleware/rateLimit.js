const WINDOW_MS = 60 * 1000; // 1 минута
const MAX_REQUESTS = 30;     // максимум 30 запросов в минуту на клиента

const clients = new Map();

function rateLimitMiddleware(req, res, next) {
  const key = req.header('X-User-Id') || req.ip || 'anonymous';
  const now = Date.now();

  let entry = clients.get(key);
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    entry = { count: 1, windowStart: now };
    clients.set(key, entry);
    return next();
  }

  entry.count += 1;

  if (entry.count > MAX_REQUESTS) {
    const retryAfterSec = Math.ceil((WINDOW_MS - (now - entry.windowStart)) / 1000);
    res.set('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Превышен лимит запросов (' + MAX_REQUESTS + ' в минуту). Повторите через ' + retryAfterSec + ' сек.'
      }
    });
  }

  return next();
}

module.exports = { rateLimitMiddleware };
