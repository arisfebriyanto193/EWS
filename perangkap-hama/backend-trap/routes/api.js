const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');

const { verifyAuth, requireRole, verifyDeviceOrAuth } = require('../middleware/authMiddleware');

const authController = require('../controllers/authController');
const trapController = require('../controllers/trapController');
const logController = require('../controllers/logController');

// Rate limiter login
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Terlalu banyak percobaan login gagal. Silakan coba kembali dalam 15 menit.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// 1. Auth Routes
router.post('/auth/login', loginLimiter, authController.login);
router.get('/auth/me', verifyAuth, authController.getMe);
router.get('/auth/users', verifyAuth, requireRole('superadmin'), authController.getUsers);
router.put('/auth/profile', verifyAuth, authController.updateProfile);
router.put('/auth/change-password', verifyAuth, authController.changePassword);

// 2. Pest Trap Routes
router.get('/traps', trapController.getAllTraps);
router.post('/traps', verifyAuth, trapController.createTrap);
router.get('/traps/:id', trapController.getTrapById);
router.put('/traps/:id', verifyAuth, trapController.updateTrap);
router.delete('/traps/:id', verifyAuth, requireRole('superadmin'), trapController.deleteTrap);
router.post('/traps/:id/control', verifyAuth, trapController.controlTrap);
router.get('/traps/:id/battery-history', trapController.getBatteryHistory);

// 3. Trap Logs & CSV Export
router.get('/logs/traps', logController.getTrapLogs);
router.get('/logs/export/csv', logController.exportTrapCsv);

// 4. HTTP Webhook Ingestion Fallback (untuk ESP32 jika menggunakan HTTP POST)
router.post('/telemetry/trap', verifyDeviceOrAuth, logController.postTrapTelemetryHttp);

// 5. Fallback alarms endpoint if queried by shared components
router.get('/alarms', (req, res) => {
  res.json({ success: true, count: 0, data: [] });
});

module.exports = router;
