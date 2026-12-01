const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');

const { verifyAuth, requireRole, verifyDeviceOrAuth } = require('../middleware/authMiddleware');

const authController = require('../controllers/authController');
const ewsController = require('../controllers/ewsController');
const trapController = require('../controllers/trapController');
const alarmController = require('../controllers/alarmController');
const logController = require('../controllers/logController');

// Rate limiter untuk login pencegah brute force
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Terlalu banyak percobaan login gagal. Silakan coba kembali dalam 15 menit.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Rate limiter untuk request OTP Telkomsel
const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  message: { success: false, message: 'Terlalu banyak permintaan OTP. Silakan tunggu beberapa saat.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// 1. Auth Routes
router.post('/auth/login', loginLimiter, authController.login);
router.get('/auth/me', verifyAuth, authController.getMe);
router.get('/auth/users', verifyAuth, requireRole('superadmin'), authController.getUsers);
router.put('/auth/profile', verifyAuth, authController.updateProfile);
router.put('/auth/change-password', verifyAuth, authController.changePassword);

// 2. EWS Nodes Routes
router.get('/ews', ewsController.getAllEws);
router.post('/ews', verifyAuth, ewsController.createEws);
router.get('/ews/:id', ewsController.getEwsById);
router.put('/ews/:id', verifyAuth, ewsController.updateEws);
router.delete('/ews/:id', verifyAuth, requireRole('superadmin'), ewsController.deleteEws);
router.put('/ews/:id/thresholds', verifyAuth, ewsController.updateThresholds);
router.put('/ews/:id/telegram', verifyAuth, ewsController.updateTelegramConfig);
router.post('/ews/:id/telegram/test', verifyAuth, ewsController.testTelegram);
router.post('/ews/:id/control', verifyAuth, ewsController.controlActuator);
router.post('/ews/:id/telkomsel/request-otp', verifyAuth, otpLimiter, ewsController.requestTelkomselOtp);
router.post('/ews/:id/telkomsel/verify-otp', verifyAuth, ewsController.verifyTelkomselOtp);
router.post('/ews/:id/telkomsel/refresh', verifyAuth, ewsController.refreshTelkomselQuota);
router.delete('/ews/:id/telkomsel', verifyAuth, requireRole('superadmin'), ewsController.deleteTelkomselConfig);
router.get('/ews/:id/download-storage', verifyAuth, ewsController.downloadDeviceStorage);

// 3. Pest Trap Routes
router.get('/traps', trapController.getAllTraps);
router.post('/traps', verifyAuth, trapController.createTrap);
router.get('/traps/:id', trapController.getTrapById);
router.put('/traps/:id', verifyAuth, trapController.updateTrap);
router.delete('/traps/:id', verifyAuth, requireRole('superadmin'), trapController.deleteTrap);
router.post('/traps/:id/control', verifyAuth, trapController.controlTrap);
router.get('/traps/:id/battery-history', trapController.getBatteryHistory);

// 4. Alarm History & Mitigation Routes
router.get('/alarms', alarmController.getAlarms);
router.post('/alarms/:id/acknowledge', verifyAuth, alarmController.acknowledgeAlarm);
router.post('/alarms/:id/resolve', verifyAuth, alarmController.resolveAlarm);

// 5. Sensor Telemetry Logs & CSV Export
router.get('/logs/sensor', logController.getSensorLogs);
router.get('/logs/traps', logController.getTrapLogs);
router.get('/logs/export/summary', logController.getSensorExportSummary);
router.get('/logs/export/csv', logController.exportSensorCsv);

// 6. HTTP Webhook Ingestion Fallback (untuk ESP32 jika menggunakan HTTP POST)
router.post('/telemetry/ews', verifyDeviceOrAuth, logController.postEwsTelemetryHttp);
router.post('/telemetry/trap', verifyDeviceOrAuth, logController.postTrapTelemetryHttp);

module.exports = router;
