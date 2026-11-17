const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'ews_jwt_secret_key_2026';
const DEVICE_SECRET_KEY = process.env.DEVICE_SECRET_KEY || 'ews_device_key_secret_2026';

/**
 * Middleware untuk memverifikasi JWT Token pada request HTTP
 */
function verifyAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  let token = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.query && req.query.token) {
    token = req.query.token;
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Akses ditolak: Token otentikasi diperlukan',
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Sesi tidak valid atau telah kedaluwarsa. Silakan login kembali.',
    });
  }
}

/**
 * Middleware untuk memverifikasi hak akses berdasarkan peran (Role-Based Access Control)
 * @param  {...string} allowedRoles - Daftar role yang diizinkan (superadmin otomatis diizinkan)
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Otentikasi diperlukan' });
    }

    if (req.user.role === 'superadmin') {
      return next();
    }

    if (allowedRoles.includes(req.user.role)) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: 'Akses ditolak: Anda tidak memiliki izin untuk melakukan tindakan ini',
    });
  };
}

/**
 * Middleware untuk rute telemetri IoT (mengizinkan JWT petugas ATAU Device Key ESP32)
 */
function verifyDeviceOrAuth(req, res, next) {
  const deviceKey = req.headers['x-device-key'] || req.query.deviceKey || req.body?.deviceKey;
  if (deviceKey && deviceKey === DEVICE_SECRET_KEY) {
    req.isDevice = true;
    return next();
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.user = decoded;
      return next();
    } catch {
      // lanjut ke penolakan jika token gagal
    }
  }

  return res.status(401).json({
    success: false,
    message: 'Akses ditolak: Diperlukan Device Secret Key atau Token otentikasi valid',
  });
}

module.exports = {
  verifyAuth,
  requireRole,
  verifyDeviceOrAuth,
};
