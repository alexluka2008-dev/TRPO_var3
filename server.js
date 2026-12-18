require('dotenv').config();
const path = require('path');
const express = require('express');
const swaggerUi = require('swagger-ui-express');

const { getPool } = require('./src/config/db');
const { rateLimitMiddleware } = require('./src/middleware/rateLimit');
const { attachUser } = require('./src/middleware/authAndForbidden');
const { errorHandler } = require('./src/middleware/errorHandler');
const apiRoutes = require('./src/routes/api.routes');
const { generateOpenApiSpec } = require('./src/config/swagger');

const app = express();
const PORT = process.env.PORT || 3000;

// 1. Автогенерация файла openapi.yaml в корень проекта и подключение Swagger UI
const openApiSpec = generateOpenApiSpec();
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
app.get('/openapi.yaml', (req, res) => {
  res.sendFile(path.join(__dirname, 'openapi.yaml'));
});

// 2. Парсинг JSON и обязательный middleware 429 TOO MANY REQUESTS
app.use(express.json());
app.use(rateLimitMiddleware);

// 3. Загрузка пользователя из БД по X-User-Id (для проверки 401/403 FORBIDDEN)
app.use(attachUser);

// 4. Все 25 эндпоинтов ИС «Баня и Сауна» (ЛР № 4)
app.use('/api/v1', apiRoutes);

// 5. Эндпоинт из ЛР № 3 (Вариант № 3: число прописью)
const ONES_MALE = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const ONES_FEMALE = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const TEENS = [
  'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать',
  'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'
];
const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
const HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
const SCALES = [
  ['', '', '', false],
  ['тысяча', 'тысячи', 'тысяч', true],
  ['миллион', 'миллиона', 'миллионов', false],
  ['миллиард', 'миллиарда', 'миллиардов', false],
  ['триллион', 'триллиона', 'триллионов', false],
  ['квадриллион', 'квадриллиона', 'квадриллионов', false],
  ['квинтиллион', 'квинтиллиона', 'квинтиллионов', false]
];

function getScaleForm(num, form1, form2, form5) {
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 19) return form5;
  const mod10 = num % 10;
  if (mod10 === 1) return form1;
  if (mod10 >= 2 && mod10 <= 4) return form2;
  return form5;
}

function tripletToWords(triplet, isFemale) {
  const words = new Array();
  const h = Math.floor(triplet / 100);
  const t = Math.floor((triplet % 100) / 10);
  const o = triplet % 10;
  if (h > 0) words.push(HUNDREDS.at(h));
  if (t === 1) {
    words.push(TEENS.at(o));
  } else {
    if (t > 1) words.push(TENS.at(t));
    if (o > 0) words.push(isFemale ? ONES_FEMALE.at(o) : ONES_MALE.at(o));
  }
  return words.join(' ');
}

function integerStringToWords(rawStr) {
  const trimmed = rawStr.trim();
  const isNegative = trimmed.startsWith('-');
  const digits = trimmed.replace(/^[+-]/, '');
  if (BigInt(digits) === 0n) return 'ноль';

  const parts = new Array();
  let remaining = digits;
  let scaleIndex = 0;
  while (remaining.length > 0) {
    const chunkStr = remaining.slice(-3);
    remaining = remaining.slice(0, -3);
    const triplet = parseInt(chunkStr, 10);
    if (triplet > 0) {
      const scaleItem = SCALES.at(scaleIndex);
      const tripletText = tripletToWords(triplet, scaleItem.at(3));
      const scaleWord = scaleIndex > 0 ? getScaleForm(triplet, scaleItem.at(0), scaleItem.at(1), scaleItem.at(2)) : '';
      parts.unshift([tripletText, scaleWord].filter(Boolean).join(' '));
    }
    scaleIndex++;
  }
  const result = parts.join(' ');
  return isNegative ? 'минус ' + result : result;
}

app.post('/api/v1/number-to-words', (req, res) => {
  const { number } = req.body || {};
  if (number === undefined || number === null || typeof number !== 'string') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Поле "number" обязательно и должно передаваться в виде строки' } });
  }
  const trimmed = number.trim();
  if (trimmed.length === 0) {
    return res.status(400).json({ error: { code: 'EMPTY_STRING', message: 'Передана пустая строка' } });
  }
  if (!/^[+-]?\d+$/.test(trimmed)) {
    return res.status(400).json({ error: { code: 'INVALID_INTEGER_FORMAT', message: 'Строка должна содержать только знаковое целое число' } });
  }
  const digitsOnly = trimmed.replace(/^[+-]/, '').replace(/^0+(?=\d)/, '');
  if (digitsOnly.length > 21) {
    return res.status(400).json({ error: { code: 'NUMBER_OUT_OF_RANGE', message: 'Число превышает максимально поддерживаемую разрядность (21 цифра)' } });
  }
  const words = integerStringToWords(trimmed);
  console.log('[Сервер] Входная строка: "' + number + '" -> Результат: "' + words + '"');
  return res.status(200).json({ data: { input: trimmed, words } });
});

// 6. Централизованный обработчик ошибок
app.use(errorHandler);

async function start() {
  try {
    await getPool();
    console.log('Успешное подключение к базе данных (' + (process.env.DATABASE_URL ? 'PostgreSQL / Render' : 'MS SQL Server') + ')');

    app.listen(PORT, () => {
      console.log('Сервер запущен: http://localhost:' + PORT);
      console.log('Swagger UI:      http://localhost:' + PORT + '/api-docs');
      console.log('OpenAPI YAML:    http://localhost:' + PORT + '/openapi.yaml');
    });
  } catch (err) {
    console.error('Ошибка подключения к SQL Server:', err.message);
    process.exit(1);
  }
}

start();
