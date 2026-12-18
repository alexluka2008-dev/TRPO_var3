const { Router } = require('express');
const { requireAuth, forbidIfAuthenticated, requireRoles } = require('../middleware/authAndForbidden');
const authCtrl = require('../controllers/auth.controller');
const roomsCtrl = require('../controllers/rooms.controller');
const bookingsCtrl = require('../controllers/bookings.controller');
const adminCtrl = require('../controllers/admin.controller');

const router = Router();

// 1-6. Авторизация и учётная запись
router.post('/auth/login', forbidIfAuthenticated, authCtrl.login);
router.post('/auth/register', forbidIfAuthenticated, authCtrl.register);
router.post('/auth/confirm-email', forbidIfAuthenticated, authCtrl.confirmEmail);
router.post('/auth/password-reset', forbidIfAuthenticated, authCtrl.passwordReset);
router.get('/account', requireAuth, authCtrl.getAccount);
router.post('/auth/logout', requireAuth, authCtrl.logout);

// 7-12. Банные помещения и слоты
router.get('/rooms', roomsCtrl.getRooms);
router.get('/rooms/:id', roomsCtrl.getRoomById);
router.get('/rooms/:id/slots', roomsCtrl.getRoomSlots);
router.post('/rooms', requireRoles('ADMIN'), roomsCtrl.createRoom);
router.patch('/rooms/:id', requireRoles('OPERATOR', 'ADMIN'), roomsCtrl.updateRoom);
router.delete('/rooms/:id', requireRoles('ADMIN'), roomsCtrl.deleteRoom);

// 13-17. Бронирования
router.get('/bookings', requireAuth, bookingsCtrl.getBookings);
router.get('/bookings/:id', requireAuth, bookingsCtrl.getBookingById);
router.post('/bookings', requireRoles('USER', 'OPERATOR', 'ADMIN'), bookingsCtrl.createBooking);
router.patch('/bookings/:id', requireRoles('USER', 'OPERATOR', 'ADMIN'), bookingsCtrl.updateBooking);
router.delete('/bookings/:id', requireRoles('ADMIN'), bookingsCtrl.deleteBooking);

// 18-20. Пользователи (клиенты)
router.get('/users', requireRoles('OPERATOR', 'ADMIN'), adminCtrl.getUsers);
router.get('/users/:id', requireRoles('OPERATOR', 'ADMIN'), adminCtrl.getUserById);
router.patch('/users/:id', requireRoles('OPERATOR', 'ADMIN'), adminCtrl.updateUser);

// 21-24. Операторы
router.get('/operators', requireRoles('ADMIN'), adminCtrl.getOperators);
router.get('/operators/:id', requireRoles('ADMIN'), adminCtrl.getOperatorById);
router.post('/operators', requireRoles('ADMIN'), adminCtrl.createOperator);
router.patch('/operators/:id', requireRoles('ADMIN'), adminCtrl.updateOperator);

// 25. Статистика
router.get('/statistics', requireRoles('ADMIN'), adminCtrl.getStatistics);

module.exports = router;
