const express = require('express');

const app = express();
const PORT = 3000;

app.use(express.json());

// Обработка некорректного JSON в теле запроса
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Некорректный формат JSON в теле запроса'
      }
    });
  }
  next();
});

const ONES_MALE = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const ONES_FEMALE = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const TEENS = [
  'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать',
  'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'
];
const TENS = [
  '', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят',
  'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'
];
const HUNDREDS = [
  '', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот',
  'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'
];

// Разряды: [ед. число (1), род. ед. (2-4), род. мн. (0, 5-9), женский род]
const SCALES = [
  ['', '', '', false],
  ['тысяча', 'тысячи', 'тысяч', true],
  ['миллион', 'миллиона', 'миллионов', false],
  ['миллиард', 'миллиарда', 'миллиардов', false],
  ['триллион', 'триллиона', 'триллионов', false],
  ['квадриллион', 'квадриллиона', 'квадриллионов', false],
  ['квинтиллион', 'квинтиллиона', 'квинтиллионов', false]
];

function getScaleForm(num, forms) {
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 19) return forms[2];
  const mod10 = num % 10;
  if (mod10 === 1) return forms[0];
  if (mod10 >= 2 && mod10 <= 4) return forms[1];
  return forms[2];
}

function tripletToWords(triplet, isFemale) {
  const words = [];
  const h = Math.floor(triplet / 100);
  const t = Math.floor((triplet % 100) / 10);
  const o = triplet % 10;

  if (h > 0) words.push(HUNDREDS[h]);

  if (t === 1) {
    words.push(TEENS[o]);
  } else {
    if (t > 1) words.push(TENS[t]);
    if (o > 0) {
      words.push(isFemale ? ONES_FEMALE[o] : ONES_MALE[o]);
    }
  }
  return words.join(' ');
}

function integerStringToWords(rawStr) {
  const trimmed = rawStr.trim();
  const isNegative = trimmed.startsWith('-');
  const digits = trimmed.replace(/^[+-]/, '');

  if (BigInt(digits) === 0n) {
    return 'ноль';
  }

  const parts = [];
  let remaining = digits;
  let scaleIndex = 0;

  while (remaining.length > 0) {
    const chunkStr = remaining.slice(-3);
    remaining = remaining.slice(0, -3);
    const triplet = parseInt(chunkStr, 10);

    if (triplet > 0) {
      const [form1, form2, form5, isFemale] = SCALES[scaleIndex];
      const tripletText = tripletToWords(triplet, isFemale);
      const scaleWord = scaleIndex > 0 ? getScaleForm(triplet, [form1, form2, form5]) : '';
      parts.unshift([tripletText, scaleWord].filter(Boolean).join(' '));
    }
    scaleIndex++;
  }

  const result = parts.join(' ');
  return isNegative ? `минус ${result}` : result;
}

// Endpoint Варианта №3: перевод знакового целого числа из строки в текст прописью
app.post('/api/v1/number-to-words', (req, res) => {
  const { number } = req.body || {};

  // Проверка 1: наличие поля и тип string
  if (number === undefined || number === null || typeof number !== 'string') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Поле "number" обязательно и должно передаваться в виде строки'
      }
    });
  }

  const trimmed = number.trim();

  // Проверка 2: пустая строка
  if (trimmed.length === 0) {
    return res.status(400).json({
      error: {
        code: 'EMPTY_STRING',
        message: 'Передана пустая строка'
      }
    });
  }

  // Проверка 3: формат знакового целого числа (запрет букв, пробелов внутри, дробной части)
  if (!/^[+-]?\d+$/.test(trimmed)) {
    return res.status(400).json({
      error: {
        code: 'INVALID_INTEGER_FORMAT',
        message: 'Строка должна содержать только знаковое целое число (например, "-1211" или "42")'
      }
    });
  }

  // Проверка 4: ограничение разрядности (до 21 значащей цифры, т.е. до квинтиллионов)
  const digitsOnly = trimmed.replace(/^[+-]/, '').replace(/^0+(?=\d)/, '');
  if (digitsOnly.length > 21) {
    return res.status(400).json({
      error: {
        code: 'NUMBER_OUT_OF_RANGE',
        message: 'Число превышает максимально поддерживаемую разрядность (21 цифра)'
      }
    });
  }

  const words = integerStringToWords(trimmed);

  // Вывод результата на экран (в консоль сервера) согласно заданию
  console.log(`[Сервер] Входная строка: "${number}" -> Результат: "${words}"`);

  return res.status(200).json({
    data: {
      input: trimmed,
      words: words
    }
  });
});

app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
