const db = require('../database/db');
const wsService = require('./websocketService');
const TelemetryService = require('./telemetryService');
const { formatWib, formatWibIsoDate, getWibParts, parseWibDateInput } = require('../utils/dateUtils');

/**
 * Service terjadwal untuk mengirim perintah RESTART_DEVICE ke seluruh titik EWS
 * setiap hari pada pukul 00:00 WIB (pergantian hari).
 */
class DailyRestartService {
  constructor() {
    this.intervalHandle = null;
    this.checkIntervalMs = 15000; // Periksa setiap 15 detik agar tepat mengenai 00:00 WIB
    this.targetHour = '00';
    this.targetMinute = '00';
    this.lastRestartWibDate = null;
    this.isRunning = false;
    this.isExecuting = false;
  }

  /**
   * Mulai scheduler restart harian
   */
  start() {
    if (this.isRunning) return;

    const enabled = process.env.AUTO_DAILY_RESTART_ENABLED !== 'false';
    if (!enabled) {
      console.log('⏸️ [DailyRestart] Scheduler restart harian dinonaktifkan via AUTO_DAILY_RESTART_ENABLED=false');
      return;
    }

    this.isRunning = true;
    console.log(
      `🔄 [DailyRestart] Scheduler restart harian ESP32 aktif (Jadwal: ${this.targetHour}:${this.targetMinute} WIB setiap pergantian hari)`
    );

    this.checkSchedule().catch((err) => {
      console.error('❌ [DailyRestart] Error pengecekan awal:', err.message);
    });

    this.intervalHandle = setInterval(() => {
      this.checkSchedule().catch((err) => {
        console.error('❌ [DailyRestart] Error pengecekan jadwal:', err.message);
      });
    }, this.checkIntervalMs);
  }

  /**
   * Hentikan scheduler restart harian
   */
  stop() {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
    this.isRunning = false;
    console.log('🛑 [DailyRestart] Scheduler restart harian dihentikan');
  }

  /**
   * Cek apakah waktu saat ini sudah memasuki 00:00 WIB dan belum dijalankan hari ini
   */
  async checkSchedule(now = new Date()) {
    if (this.isExecuting) return { triggered: false, reason: 'already_executing' };

    const wib = getWibParts(now);
    const todayWib = formatWibIsoDate(now);
    if (!wib || !todayWib) return { triggered: false, reason: 'invalid_date' };

    if (wib.hour !== this.targetHour || wib.minute !== this.targetMinute) {
      return { triggered: false, reason: 'outside_schedule_window' };
    }

    if (this.lastRestartWibDate === todayWib) {
      return { triggered: false, reason: 'already_triggered_today' };
    }

    this.isExecuting = true;
    try {
      // Cegah eksekusi ganda jika server baru restart di menit 00:00 yang sama
      const alreadyLoggedToday = await this.hasTriggeredTodayInDb(todayWib);
      if (alreadyLoggedToday) {
        this.lastRestartWibDate = todayWib;
        return { triggered: false, reason: 'already_logged_today_in_db' };
      }

      this.lastRestartWibDate = todayWib;
      const result = await this.restartAllEwsDevices('midnight_scheduler', now);
      return { triggered: true, todayWib, ...result };
    } finally {
      this.isExecuting = false;
    }
  }

  /**
   * Cek apakah perintah restart terjadwal sudah tercatat hari ini di DB
   */
  async hasTriggeredTodayInDb(todayWib) {
    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();
    if (!pool || !isDbConnected) return false;

    const startOfTodayWib = parseWibDateInput(todayWib, false);
    if (!startOfTodayWib) return false;

    try {
      const [rows] = await pool.query(
        `SELECT id FROM device_command_logs
         WHERE device_type = 'ews'
           AND command = 'RESTART_DEVICE'
           AND issued_by = 'system_midnight_scheduler'
           AND created_at >= ?
         LIMIT 1`,
        [startOfTodayWib]
      );
      return rows.length > 0;
    } catch (err) {
      console.warn('⚠️ [DailyRestart] Gagal cek riwayat restart hari ini:', err.message);
      return false;
    }
  }

  /**
   * Kumpulkan seluruh ID EWS (dari database MySQL, memoryStore, dan subscriber WebSocket aktif)
   */
  async getAllEwsIds() {
    const idSet = new Set();
    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (pool && isDbConnected) {
      const [rows] = await pool.query('SELECT id FROM ews_nodes ORDER BY id ASC');
      for (const row of rows) {
        if (row.id) idSet.add(row.id);
      }
    } else if (db.memoryStore && db.memoryStore.ewsNodes) {
      for (const id of Object.keys(db.memoryStore.ewsNodes)) {
        if (id) idSet.add(id);
      }
    }

    // Sertakan juga node EWS yang sedang berlangganan topik command via WebSocket
    if (wsService.subscriptions) {
      for (const topic of Object.keys(wsService.subscriptions)) {
        const match = topic.match(/^ews\/([^/+]+)\/command$/);
        if (match && match[1]) {
          idSet.add(match[1]);
        }
      }
    }

    return Array.from(idSet).sort();
  }

  /**
   * Kirim perintah RESTART_DEVICE ke semua ID EWS
   */
  async restartAllEwsDevices(reason = 'midnight_scheduler', now = new Date()) {
    const ewsIds = await this.getAllEwsIds();
    const scheduledTimeWib = formatWib(now, true);
    const timestamp = now.toISOString();

    if (ewsIds.length === 0) {
      console.log(`ℹ️ [DailyRestart] Tidak ada titik EWS terdaftar saat pergantian hari (${scheduledTimeWib})`);
      return { count: 0, deviceIds: [] };
    }

    console.log(
      `🔄 [DailyRestart] Pergantian hari (${scheduledTimeWib}) - Mengirim perintah RESTART_DEVICE ke ${ewsIds.length} titik EWS: ${ewsIds.join(', ')}`
    );

    for (const ewsId of ewsIds) {
      const innerPayload = {
        command: 'RESTART_DEVICE',
        reason,
        scheduledTimeWib,
        issuedBy: 'System Scheduler (00:00 WIB)',
      };

      wsService.publish(`ews/${ewsId}/command`, {
        command: 'RESTART_DEVICE',
        payload: innerPayload,
        timestamp,
      });

      await TelemetryService.recordCommand(
        ewsId,
        'ews',
        'RESTART_DEVICE',
        innerPayload,
        'system_midnight_scheduler'
      );
    }

    return { count: ewsIds.length, deviceIds: ewsIds };
  }
}

const dailyRestartService = new DailyRestartService();
module.exports = dailyRestartService;
