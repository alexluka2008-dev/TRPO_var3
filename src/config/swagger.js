const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const swaggerJsdoc = require('swagger-jsdoc');

const errResponse = (desc) => ({
  description: desc,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' }
    }
  }
});

const authHeader = [{
  name: 'X-User-Id',
  in: 'header',
  required: true,
  schema: { type: 'string', format: 'uuid', example: '11111111-1111-4111-8111-111111111101' },
  description: 'UUID авторизованной учётной записи'
}];

const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', format: 'uuid' },
  description: 'Уникальный идентификатор (UUID)'
};

const jsonBody = (props, required = []) => ({
  required: true,
  content: {
    'application/json': {
      schema: { type: 'object', required, properties: props }
    }
  }
});

const okResp = (desc, dataSchema) => ({
  description: desc,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: { data: dataSchema }
      }
    }
  }
});

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'ИС «Баня и Сауна» — REST API',
      version: '1.0.0',
      description: 'Серверное ПО по ТЗ и архитектуре (Лабораторная работа № 4). Включает 25 эндпоинтов системы бронирования, middleware 403 FORBIDDEN и 429 TOO MANY REQUESTS, а также эндпоинт ЛР № 3.'
    },
    servers: [{ url: 'http://localhost:3000', description: 'Локальный сервер разработки' }],
    components: {
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string', description: 'Машинный код ошибки', example: 'FORBIDDEN' },
                message: { type: 'string', description: 'Пояснение ошибки на русском языке' }
              }
            }
          }
        }
      }
    },
    paths: {
      '/api/v1/auth/login': {
        post: {
          tags: ['Auth'],
          summary: '1. Вход в учётную запись',
          requestBody: jsonBody({
            email: { type: 'string', description: 'Email пользователя', example: 'admin@banya.example' },
            password: { type: 'string', description: 'Пароль', example: 'Admin12345!' }
          }, ['email', 'password']),
          responses: {
            200: okResp('Успешный вход', {
              type: 'object',
              properties: {
                userId: { type: 'string', format: 'uuid' },
                email: { type: 'string' },
                fullName: { type: 'string' },
                role: { type: 'string', enum: ['USER', 'OPERATOR', 'ADMIN'] }
              }
            }),
            400: errResponse('VALIDATION_ERROR'),
            401: errResponse('INVALID_CREDENTIALS'),
            403: errResponse('ALREADY_AUTHENTICATED / EMAIL_NOT_CONFIRMED / ACCOUNT_BLOCKED'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        }
      },
      '/api/v1/auth/register': {
        post: {
          tags: ['Auth'],
          summary: '2. Регистрация нового пользователя',
          requestBody: jsonBody({
            email: { type: 'string', description: 'Уникальный email' },
            password: { type: 'string', description: 'Пароль (8-128 символов, буква и цифра)' },
            fullName: { type: 'string', description: 'ФИО пользователя' },
            phone: { type: 'string', description: 'Контактный телефон' }
          }, ['email', 'password', 'fullName']),
          responses: {
            201: okResp('Пользователь зарегистрирован', { type: 'object' }),
            400: errResponse('VALIDATION_ERROR'),
            403: errResponse('ALREADY_AUTHENTICATED'),
            409: errResponse('EMAIL_ALREADY_EXISTS'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        }
      },
      '/api/v1/auth/confirm-email': {
        post: {
          tags: ['Auth'],
          summary: '3. Подтверждение email',
          requestBody: jsonBody({ email: { type: 'string', description: 'Email для подтверждения' } }, ['email']),
          responses: {
            200: okResp('Email подтверждён', { type: 'object', properties: { confirmed: { type: 'boolean' } } }),
            400: errResponse('VALIDATION_ERROR'),
            403: errResponse('ALREADY_AUTHENTICATED'),
            404: errResponse('ACCOUNT_NOT_FOUND'),
            409: errResponse('EMAIL_ALREADY_CONFIRMED'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        }
      },
      '/api/v1/auth/password-reset': {
        post: {
          tags: ['Auth'],
          summary: '4. Сброс (замена) пароля',
          requestBody: jsonBody({
            email: { type: 'string', description: 'Подтверждённый email' },
            newPassword: { type: 'string', description: 'Новый пароль' }
          }, ['email', 'newPassword']),
          responses: {
            200: okResp('Пароль изменён', { type: 'object', properties: { reset: { type: 'boolean' } } }),
            400: errResponse('VALIDATION_ERROR'),
            403: errResponse('ALREADY_AUTHENTICATED / EMAIL_NOT_CONFIRMED'),
            404: errResponse('ACCOUNT_NOT_FOUND'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        }
      },
      '/api/v1/account': {
        get: {
          tags: ['Auth'],
          summary: '5. Получение профиля текущей учётной записи',
          parameters: authHeader,
          responses: {
            200: okResp('Данные текущего пользователя', { type: 'object' }),
            401: errResponse('UNAUTHORIZED'),
            403: errResponse('ACCOUNT_BLOCKED'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        }
      },
      '/api/v1/auth/logout': {
        post: {
          tags: ['Auth'],
          summary: '6. Выход из учётной записи',
          parameters: authHeader,
          responses: {
            200: okResp('Выход выполнен', { type: 'object', properties: { loggedOut: { type: 'boolean' } } }),
            401: errResponse('UNAUTHORIZED'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        }
      },
      '/api/v1/rooms': {
        get: {
          tags: ['Rooms'],
          summary: '7. Список банных помещений',
          parameters: [
            { name: 'type', in: 'query', schema: { type: 'string', enum: ['BANYA', 'SAUNA'] }, description: 'Тип помещения' },
            { name: 'minCapacity', in: 'query', schema: { type: 'integer' }, description: 'Минимальная вместимость' },
            { name: 'maxPrice', in: 'query', schema: { type: 'number' }, description: 'Максимальная цена за час' },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['AVAILABLE', 'MAINTENANCE', 'CLOSED'] }, description: 'Статус' }
          ],
          responses: {
            200: okResp('Список помещений', { type: 'array', items: { type: 'object' } }),
            400: errResponse('VALIDATION_ERROR'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        },
        post: {
          tags: ['Rooms'],
          summary: '10. Добавление нового помещения (ADMIN)',
          parameters: authHeader,
          requestBody: jsonBody({
            name: { type: 'string', description: 'Название помещения' },
            type: { type: 'string', enum: ['BANYA', 'SAUNA'], description: 'Тип' },
            pricePerHour: { type: 'number', description: 'Цена за час' },
            capacity: { type: 'integer', description: 'Вместимость (чел.)' },
            statusCode: { type: 'string', enum: ['AVAILABLE', 'MAINTENANCE', 'CLOSED'], description: 'Начальный статус' },
            description: { type: 'string', description: 'Описание' }
          }, ['name', 'type', 'pricePerHour', 'capacity', 'statusCode']),
          responses: {
            201: okResp('Помещение создано', { type: 'object' }),
            400: errResponse('VALIDATION_ERROR'),
            401: errResponse('UNAUTHORIZED'),
            403: errResponse('FORBIDDEN'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        }
      },
      '/api/v1/rooms/{id}': {
        get: {
          tags: ['Rooms'],
          summary: '8. Карточка одного помещения',
          parameters: [idParam],
          responses: {
            200: okResp('Детальная информация о помещении', { type: 'object' }),
            400: errResponse('VALIDATION_ERROR'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        },
        patch: {
          tags: ['Rooms'],
          summary: '11. Редактирование помещения (OPERATOR / ADMIN)',
          parameters: [...authHeader, idParam],
          requestBody: jsonBody({
            name: { type: 'string', description: 'Новое название (только ADMIN)' },
            type: { type: 'string', enum: ['BANYA', 'SAUNA'], description: 'Тип (только ADMIN)' },
            pricePerHour: { type: 'number', description: 'Тариф (только ADMIN)' },
            capacity: { type: 'integer', description: 'Вместимость (только ADMIN)' },
            statusCode: { type: 'string', enum: ['AVAILABLE', 'MAINTENANCE', 'CLOSED'], description: 'Статус помещения' },
            description: { type: 'string', description: 'Описание (только ADMIN)' }
          }),
          responses: {
            200: okResp('Помещение обновлено', { type: 'object' }),
            400: errResponse('VALIDATION_ERROR'),
            401: errResponse('UNAUTHORIZED'),
            403: errResponse('FORBIDDEN'),
            404: errResponse('ROOM_NOT_FOUND'),
            429: errResponse('TOO_MANY_REQUESTS')
          }
        },
        delete: {
          tags: ['Rooms'],
          summary: '12. Удаление помещения (ADMIN)',
          parameters: [...authHeader, idParam],
          responses: {
            200: okResp('Помещение удалено', { type: 'object', properties: { deleted: { type: 'boolean' } } }),
            401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
404: errResponse('ROOM_NOT_FOUND'),
409: errResponse('ROOM_HAS_ACTIVE_BOOKINGS'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/rooms/{id}/slots': {
get: {
tags: ['Rooms'],
summary: '9. Доступные временные слоты помещения на дату',
parameters: [
idParam,
{ name: 'date', in: 'query', required: true, schema: { type: 'string', format: 'date', example: '2026-12-16' }, description: 'Дата (YYYY-MM-DD)' }
],
responses: {
200: okResp('Сетка часовых слотов', { type: 'object' }),
400: errResponse('VALIDATION_ERROR'),
404: errResponse('ROOM_NOT_FOUND'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/bookings': {
get: {
tags: ['Bookings'],
summary: '13. Список бронирований',
parameters: [
...authHeader,
{ name: 'status', in: 'query', schema: { type: 'string' }, description: 'Фильтр по статусу' },
{ name: 'date', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Фильтр по дате' },
{ name: 'roomId', in: 'query', schema: { type: 'string', format: 'uuid' }, description: 'Фильтр по помещению' }
],
responses: {
200: okResp('Список бронирований', { type: 'array', items: { type: 'object' } }),
401: errResponse('UNAUTHORIZED'),
429: errResponse('TOO_MANY_REQUESTS')
}
},
post: {
tags: ['Bookings'],
summary: '15. Создание нового бронирования',
parameters: authHeader,
requestBody: jsonBody({
roomId: { type: 'string', format: 'uuid', description: 'UUID помещения' },
userId: { type: 'string', format: 'uuid', description: 'UUID клиента' },
bookingDate: { type: 'string', format: 'date', description: 'Дата посещения' },
startTime: { type: 'string', example: '15:00', description: 'Время начала (HH:00)' },
durationHours: { type: 'integer', description: 'Длительность в часах (1-24)' },
guestsCount: { type: 'integer', description: 'Количество гостей' },
services: { type: 'array', description: 'Дополнительные услуги [{serviceId, quantity}]', items: { type: 'object' } }
}, ['roomId', 'bookingDate', 'startTime', 'durationHours', 'guestsCount']),
responses: {
201: okResp('Бронирование создано', { type: 'object' }),
400: errResponse('VALIDATION_ERROR'),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
404: errResponse('ROOM_NOT_FOUND / SERVICE_NOT_FOUND'),
409: errResponse('ROOM_UNAVAILABLE / SLOT_ALREADY_BOOKED'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/bookings/{id}': {
get: {
tags: ['Bookings'],
summary: '14. Детали одного бронирования',
parameters: [...authHeader, idParam],
responses: {
200: okResp('Объект бронирования и услуги', { type: 'object' }),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
429: errResponse('TOO_MANY_REQUESTS')
}
},
patch: {
tags: ['Bookings'],
summary: '16. Изменение параметров или статуса бронирования',
parameters: [...authHeader, idParam],
requestBody: jsonBody({
bookingDate: { type: 'string', format: 'date', description: 'Новая дата' },
startTime: { type: 'string', description: 'Новое время начала' },
durationHours: { type: 'integer', description: 'Новая длительность' },
guestsCount: { type: 'integer', description: 'Новое число гостей' },
statusCode: { type: 'string', enum: ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED'], description: 'Новый статус' }
}),
responses: {
200: okResp('Бронирование обновлено', { type: 'object' }),
400: errResponse('VALIDATION_ERROR'),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
404: errResponse('BOOKING_NOT_FOUND'),
409: errResponse('SLOT_ALREADY_BOOKED'),
429: errResponse('TOO_MANY_REQUESTS')
}
},
delete: {
tags: ['Bookings'],
summary: '17. Удаление бронирования (ADMIN)',
parameters: [...authHeader, idParam],
responses: {
200: okResp('Бронирование удалено', { type: 'object', properties: { deleted: { type: 'boolean' } } }),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
404: errResponse('BOOKING_NOT_FOUND'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/users': {
get: {
tags: ['Users'],
summary: '18. Список Пользователей (клиентов)',
parameters: authHeader,
responses: {
200: okResp('Список клиентов', { type: 'array', items: { type: 'object' } }),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/users/{id}': {
get: {
tags: ['Users'],
summary: '19. Один Пользователь (клиент)',
parameters: [...authHeader, idParam],
responses: {
200: okResp('Карточка клиента', { type: 'object' }),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
429: errResponse('TOO_MANY_REQUESTS')
}
},
patch: {
tags: ['Users'],
summary: '20. Редактирование данных Пользователя',
parameters: [...authHeader, idParam],
requestBody: jsonBody({
fullName: { type: 'string', description: 'Новое ФИО' },
phone: { type: 'string', description: 'Новый телефон' },
isBlocked: { type: 'boolean', description: 'Блокировка (только ADMIN)' }
}),
responses: {
200: okResp('Данные клиента обновлены', { type: 'object' }),
400: errResponse('VALIDATION_ERROR'),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
404: errResponse('ACCOUNT_NOT_FOUND'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/operators': {
get: {
tags: ['Operators'],
summary: '21. Список Операторов (ADMIN)',
parameters: authHeader,
responses: {
200: okResp('Список операторов', { type: 'array', items: { type: 'object' } }),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
429: errResponse('TOO_MANY_REQUESTS')
}
},
post: {
tags: ['Operators'],
summary: '23. Создание Оператора (ADMIN)',
parameters: authHeader,
requestBody: jsonBody({
email: { type: 'string', description: 'Email оператора' },
password: { type: 'string', description: 'Пароль' },
fullName: { type: 'string', description: 'ФИО оператора' },
phone: { type: 'string', description: 'Телефон' }
}, ['email', 'password', 'fullName']),
responses: {
201: okResp('Оператор создан', { type: 'object' }),
400: errResponse('VALIDATION_ERROR'),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
409: errResponse('EMAIL_ALREADY_EXISTS'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/operators/{id}': {
get: {
tags: ['Operators'],
summary: '22. Один Оператор (ADMIN)',
parameters: [...authHeader, idParam],
responses: {
200: okResp('Карточка оператора', { type: 'object' }),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
429: errResponse('TOO_MANY_REQUESTS')
}
},
patch: {
tags: ['Operators'],
summary: '24. Редактирование Оператора (ADMIN)',
parameters: [...authHeader, idParam],
requestBody: jsonBody({
fullName: { type: 'string', description: 'ФИО' },
email: { type: 'string', description: 'Email' },
phone: { type: 'string', description: 'Телефон' },
isBlocked: { type: 'boolean', description: 'Статус блокировки' }
}),
responses: {
200: okResp('Данные оператора обновлены', { type: 'object' }),
400: errResponse('VALIDATION_ERROR'),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
404: errResponse('ACCOUNT_NOT_FOUND'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/statistics': {
get: {
tags: ['Statistics'],
summary: '25. Статистика загрузки помещений и выручки (ADMIN)',
parameters: [
...authHeader,
{ name: 'dateFrom', in: 'query', required: true, schema: { type: 'string', format: 'date', example: '2026-12-01' }, description: 'Начало периода (YYYY-MM-DD)' },
{ name: 'dateTo', in: 'query', required: true, schema: { type: 'string', format: 'date', example: '2026-12-31' }, description: 'Конец периода (YYYY-MM-DD)' }
],
responses: {
200: okResp('Сводная статистика по выручке и загрузке', { type: 'object' }),
400: errResponse('VALIDATION_ERROR'),
401: errResponse('UNAUTHORIZED'),
403: errResponse('FORBIDDEN'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
},
'/api/v1/number-to-words': {
post: {
tags: ['Lab 3 (Variant 3)'],
summary: 'Перевод знакового целого числа из строки в текст прописью (ЛР № 3)',
requestBody: jsonBody({
number: { type: 'string', example: '-1211', description: 'Строка со знаковым целым числом' }
}, ['number']),
responses: {
200: okResp('Число прописью', {
type: 'object',
properties: {
input: { type: 'string' },
words: { type: 'string' }
}
}),
400: errResponse('VALIDATION_ERROR / EMPTY_STRING / INVALID_INTEGER_FORMAT / NUMBER_OUT_OF_RANGE'),
429: errResponse('TOO_MANY_REQUESTS')
}
}
}
}
},
apis: []
};
function generateOpenApiSpec() {
const spec = swaggerJsdoc(options);
const yamlText = YAML.stringify(spec);
const outputPath = path.join(__dirname, '..', '..', 'openapi.yaml');
fs.writeFileSync(outputPath, yamlText, 'utf8');
return spec;
}
module.exports = { generateOpenApiSpec };