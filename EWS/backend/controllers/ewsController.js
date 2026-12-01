const db = require('../database/db');
const wsService = require('../services/websocketService');
const TelegramService = require('../services/telegramService');
const telkomselService = require('../services/telkomselService');
const { formatWib } = require('../utils/dateUtils');

// Helper untuk format node dari DB ke struktur EWSNode frontend
function formatEwsNode(node, telegram, telkomsel) {
  const safePitch = parseFloat(node.safe_pitch ?? 0.0);
  const safeRoll = parseFloat(node.safe_roll ?? 0.0);
  const pitchDev = Math.abs(parseFloat(node.last_pitch || 0) - safePitch);
  const rollDev = Math.abs(parseFloat(node.last_roll || 0) - safeRoll);
  const tiltDanger = parseFloat(node.tilt_danger ?? 3.0);
  const tiltWarning = parseFloat(node.tilt_warning ?? 1.5);
  const rainDanger = parseFloat(node.rain_danger ?? 50.0);
  const rainWarning = parseFloat(node.rain_warning ?? 20.0);
  const vibDanger = parseFloat(node.vibration_danger ?? 0.25);
  const rainRate = parseFloat(node.last_rainfall_rate || 0);
  const vib = parseFloat(node.last_vibration || 0);
  const soil = parseFloat(node.last_soil_moisture || 0);
  const soilWarning = parseFloat(node.soil_moisture_warning ?? 75.0);
  const batt = parseFloat(node.last_battery_voltage || 0);
  const battLow = parseFloat(node.battery_low_voltage ?? 11.8);

  const isTiltDanger = pitchDev >= tiltDanger || rollDev >= tiltDanger;
  const isRainDanger = rainRate >= rainDanger;
  const isVibDanger = vibDanger > 0 && vib >= (vibDanger * 2.0);
  const isSensorDanger = isTiltDanger || isRainDanger || isVibDanger;

  let effectiveStatus = node.status;
  let effectiveSiren = Boolean(node.siren_active);
  let effectiveStrobo = Boolean(node.strobo_active);

  // Jika pembacaan sensor normal semua (tidak bahaya), cegah sirine palsu
  if (!isSensorDanger) {
    effectiveSiren = false;
    if (effectiveStatus === 'bahaya') {
      const isTiltWarning = pitchDev >= tiltWarning || rollDev >= tiltWarning;
      const isRainWarning = rainRate >= rainWarning;
      const isSoilWarning = soil >= soilWarning;
      const isVibWarning = vibDanger > 0 && vib >= vibDanger;
      const isWarning = isTiltWarning || isRainWarning || isSoilWarning || isVibWarning;
      const isBattLow = batt > 0.5 && batt < battLow;

      if (isWarning) {
        effectiveStatus = 'siaga';
        effectiveStrobo = true;
      } else if (isBattLow) {
        effectiveStatus = 'baterai_lemah';
        effectiveStrobo = false;
      } else {
        effectiveStatus = 'aman';
        effectiveStrobo = false;
      }
    }
  }

  return {
    id: node.id,
    name: node.name,
    location: node.location,
    coordinates: {
      lat: parseFloat(node.latitude),
      lng: parseFloat(node.longitude),
    },
    status: effectiveStatus,
    sirenActive: effectiveSiren,
    stroboActive: effectiveStrobo,
    muted: Boolean(node.muted),
    sensorData: {
      pitchAngle: parseFloat(node.last_pitch || 0),
      rollAngle: parseFloat(node.last_roll || 0),
      soilMoisture: parseFloat(node.last_soil_moisture || 0),
      soilTemperature: parseFloat(node.last_soil_temp || 0),
      rainfallRate: parseFloat(node.last_rainfall_rate || 0),
      rainfallCumulative: parseFloat(node.last_rainfall_cumulative || 0),
      vibrationLevel: parseFloat(node.last_vibration || 0),
      batteryVoltage: (node.last_battery_voltage !== null && node.last_battery_voltage !== undefined && !isNaN(Number(node.last_battery_voltage)))
        ? parseFloat(node.last_battery_voltage)
        : 0,
      batteryCurrent: (node.last_battery_current !== null && node.last_battery_current !== undefined && !isNaN(Number(node.last_battery_current)))
        ? parseInt(node.last_battery_current, 10)
        : 0,
      solarCurrent: (node.last_solar_current !== null && node.last_solar_current !== undefined && !isNaN(Number(node.last_solar_current)))
        ? parseInt(node.last_solar_current, 10)
        : 0,
      gsmSignalDbm: parseInt(node.last_gsm_signal || -70, 10),
      gsmStatus: node.last_gsm_status || 'online',
      ipAddress: node.ip_address || '192.168.1.1',
      wifiSsid: node.wifi_ssid || 'WiFi EWS',
      wifiRssi: parseInt(node.wifi_rssi || -65, 10),
      microSdStorageUsedMb: parseInt(node.microsd_used_mb || 1000, 10),
      microSdStorageTotalMb: parseInt(node.microsd_total_mb || 30400, 10),
      firmwareVersion: node.firmware_version || 'v2.4.1-ESP32-A7670C',
      uptimeHours: parseInt(node.uptime_hours || 0, 10),
      lastSeenAt: node.last_seen_at ? new Date(node.last_seen_at).toISOString() : null,
      lastUpdated: node.last_seen_at ? formatWib(node.last_seen_at, false) : 'Aktif',
      lastUpdatedWib: node.last_seen_at ? formatWib(node.last_seen_at, true) : 'Aktif',
    },
    thresholds: {
      safeTiltPitch: parseFloat(node.safe_pitch ?? 0.0),
      safeTiltRoll: parseFloat(node.safe_roll ?? 0.0),
      tiltTolerance: parseFloat(node.tilt_tolerance ?? 2.0),
      tiltWarning: parseFloat(node.tilt_warning ?? 1.5),
      tiltDanger: parseFloat(node.tilt_danger ?? 3.0),
      rainWarning: parseFloat(node.rain_warning ?? 20.0),
      rainDanger: parseFloat(node.rain_danger ?? 50.0),
      rainCalibPerTip: parseFloat(node.rain_calib_per_tip ?? 0.70),
      safeSoilMoisture: parseFloat(node.safe_soil_moisture ?? 50.0),
      soilMoistureTolerance: parseFloat(node.soil_moisture_tolerance ?? 15.0),
      soilMoistureWarning: parseFloat(node.soil_moisture_warning ?? 75.0),
      soilAdcDry: parseInt(node.soil_adc_dry ?? 3300, 10),
      soilAdcWet: parseInt(node.soil_adc_wet ?? 1200, 10),
      vibrationDanger: parseFloat(node.vibration_danger ?? 0.25),
      batteryLowVoltage: parseFloat(node.battery_low_voltage ?? 11.8),
      alarmDuration: parseInt(node.alarm_duration ?? 60, 10),
      alarmPause: parseInt(node.alarm_pause ?? 30, 10),
    },
    telegramConfig: telegram
      ? {
          ewsId: telegram.ews_id,
          botToken: telegram.bot_token ? `${telegram.bot_token.slice(0, 6)}••••••••${telegram.bot_token.slice(-4)}` : '',
          hasBotToken: Boolean(telegram.bot_token),
          chatId: telegram.chat_id,
          channelName: telegram.channel_name,
          enabled: Boolean(telegram.enabled),
          notifySiaga: Boolean(telegram.notify_siaga),
          notifyBahaya: Boolean(telegram.notify_bahaya),
          notifyOffline: Boolean(telegram.notify_offline),
          notifyBateraiLemah: Boolean(telegram.notify_baterai_lemah),
          notifySensorGagal: Boolean(telegram.notify_sensor_gagal),
          notifyNormalKembali: Boolean(telegram.notify_normal_kembali),
          dailyReport: Boolean(telegram.daily_report),
          lastTestStatus: telegram.last_test_status,
          lastTestTime: telegram.last_test_time,
        }
      : {
          ewsId: node.id,
          botToken: '',
          hasBotToken: false,
          chatId: '',
          channelName: 'Belum Dikonfigurasi',
          enabled: false,
          notifySiaga: true,
          notifyBahaya: true,
          notifyOffline: true,
          notifyBateraiLemah: true,
          notifySensorGagal: true,
          notifyNormalKembali: true,
          dailyReport: false,
        },
    telkomselConfig: telkomsel
      ? {
          ewsId: telkomsel.ews_id,
          phoneNumber: telkomsel.phone_number,
          msisdn: telkomsel.msisdn,
          balance: parseFloat(telkomsel.balance || 0),
          balanceUnit: telkomsel.balance_unit || 'IDR',
          expiredDate: telkomsel.expired_date || null,
          subscriptionType: telkomsel.subscription_type || 'PraBayar',
          quotaData: typeof telkomsel.quota_data === 'string' ? JSON.parse(telkomsel.quota_data) : (telkomsel.quota_data || null),
          lastSyncedAt: telkomsel.last_synced_at ? new Date(telkomsel.last_synced_at).toISOString() : null,
          isConnected: Boolean(telkomsel.msisdn),
        }
      : {
          ewsId: node.id,
          phoneNumber: '',
          msisdn: '',
          balance: 0,
          balanceUnit: 'IDR',
          expiredDate: null,
          subscriptionType: 'PraBayar',
          quotaData: null,
          lastSyncedAt: null,
          isConnected: false,
        },
  };
}

exports.getAllEws = async (req, res) => {
  try {
    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (!isDbConnected || !pool) {
      return res.status(503).json({ success: false, message: 'Database belum terhubung' });
    }

    const [nodes] = await pool.query('SELECT * FROM ews_nodes ORDER BY id ASC');
    const [telegrams] = await pool.query('SELECT * FROM telegram_configs');
    const [telkomsels] = await pool.query('SELECT * FROM telkomsel_configs');

    const telegramMap = {};
    telegrams.forEach((t) => {
      telegramMap[t.ews_id] = t;
    });

    const telkomselMap = {};
    telkomsels.forEach((ts) => {
      telkomselMap[ts.ews_id] = ts;
    });

    const result = nodes.map((node) => {
      const formatted = formatEwsNode(node, telegramMap[node.id], telkomselMap[node.id]);
      if ((node.siren_active && !formatted.sirenActive) || (node.status === 'bahaya' && formatted.status !== 'bahaya')) {
        pool.query('UPDATE ews_nodes SET status = ?, siren_active = ?, strobo_active = ? WHERE id = ?', [
          formatted.status,
          formatted.sirenActive ? 1 : 0,
          formatted.stroboActive ? 1 : 0,
          node.id
        ]).catch(() => {});
      }
      return formatted;
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('Error fetching EWS nodes:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getEwsById = async (req, res) => {
  try {
    const { id } = req.params;
    const pool = db.getPool();
    const [nodes] = await pool.query('SELECT * FROM ews_nodes WHERE id = ?', [id]);
    if (nodes.length === 0) {
      return res.status(404).json({ success: false, message: 'Titik EWS tidak ditemukan' });
    }

    const [telegrams] = await pool.query('SELECT * FROM telegram_configs WHERE ews_id = ?', [id]);
    const [telkomsels] = await pool.query('SELECT * FROM telkomsel_configs WHERE ews_id = ?', [id]);
    const result = formatEwsNode(nodes[0], telegrams[0] || null, telkomsels[0] || null);
    if ((nodes[0].siren_active && !result.sirenActive) || (nodes[0].status === 'bahaya' && result.status !== 'bahaya')) {
      pool.query('UPDATE ews_nodes SET status = ?, siren_active = ?, strobo_active = ? WHERE id = ?', [
        result.status,
        result.sirenActive ? 1 : 0,
        result.stroboActive ? 1 : 0,
        id
      ]).catch(() => {});
    }

    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateThresholds = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      safeTiltPitch,
      safeTiltRoll,
      tiltTolerance,
      tiltWarning,
      tiltDanger,
      rainWarning,
      rainDanger,
      rainCalibPerTip,
      safeSoilMoisture,
      soilMoistureTolerance,
      soilMoistureWarning,
      soilAdcDry,
      soilAdcWet,
      vibrationDanger,
      batteryLowVoltage,
      alarmDuration,
      alarmPause,
    } = req.body;

    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (isDbConnected && pool) {
      try {
        await pool.query(
          `UPDATE ews_nodes SET
            safe_pitch = COALESCE(?, safe_pitch),
            safe_roll = COALESCE(?, safe_roll),
            tilt_tolerance = COALESCE(?, tilt_tolerance),
            tilt_warning = COALESCE(?, tilt_warning),
            tilt_danger = COALESCE(?, tilt_danger),
            rain_warning = COALESCE(?, rain_warning),
            rain_danger = COALESCE(?, rain_danger),
            rain_calib_per_tip = COALESCE(?, rain_calib_per_tip),
            safe_soil_moisture = COALESCE(?, safe_soil_moisture),
            soil_moisture_tolerance = COALESCE(?, soil_moisture_tolerance),
            soil_moisture_warning = COALESCE(?, soil_moisture_warning),
            soil_adc_dry = COALESCE(?, soil_adc_dry),
            soil_adc_wet = COALESCE(?, soil_adc_wet),
            vibration_danger = COALESCE(?, vibration_danger),
            battery_low_voltage = COALESCE(?, battery_low_voltage),
            alarm_duration = COALESCE(?, alarm_duration),
            alarm_pause = COALESCE(?, alarm_pause)
          WHERE id = ?`,
          [
            safeTiltPitch ?? req.body.safePitch,
            safeTiltRoll ?? req.body.safeRoll,
            tiltTolerance ?? req.body.tiltTol,
            tiltWarning ?? req.body.tiltWarn,
            tiltDanger ?? req.body.tiltDang,
            rainWarning ?? req.body.rainWarn,
            rainDanger ?? req.body.rainDang,
            rainCalibPerTip ?? req.body.rainCalib,
            safeSoilMoisture ?? req.body.safeSoil,
            soilMoistureTolerance ?? req.body.soilTol,
            soilMoistureWarning ?? req.body.soilWarn,
            soilAdcDry ?? req.body.soilDry,
            soilAdcWet ?? req.body.soilWet,
            vibrationDanger ?? req.body.vibDang,
            batteryLowVoltage ?? req.body.battLow,
            alarmDuration ?? req.body.alarmDur,
            alarmPause ?? req.body.alarmPau,
            id,
          ]
        );
      } catch (sqlErr) {
        // Fallback update jika kolom baru belum dimigrasi di tabel
        await pool.query(
          `UPDATE ews_nodes SET
            tilt_warning = COALESCE(?, tilt_warning),
            tilt_danger = COALESCE(?, tilt_danger),
            rain_warning = COALESCE(?, rain_warning),
            rain_danger = COALESCE(?, rain_danger),
            soil_moisture_warning = COALESCE(?, soil_moisture_warning),
            vibration_danger = COALESCE(?, vibration_danger),
            battery_low_voltage = COALESCE(?, battery_low_voltage),
            alarm_duration = COALESCE(?, alarm_duration),
            alarm_pause = COALESCE(?, alarm_pause)
          WHERE id = ?`,
          [
            tiltWarning,
            tiltDanger,
            rainWarning,
            rainDanger,
            soilMoistureWarning,
            vibrationDanger,
            batteryLowVoltage,
            alarmDuration ?? req.body.alarmDur,
            alarmPause ?? req.body.alarmPau,
            id,
          ]
        );
      }
    }

    // Broadcast update kalibrasi & ambang batas ke ESP32 dan Web Dashboard via WebSocket
    wsService.publish(`ews/${id}/command`, {
      command: 'SET_THRESHOLDS',
      ewsId: id,
      thresholds: req.body,
      timestamp: new Date().toISOString(),
    });

    return res.json({ success: true, message: `Kalibrasi & ambang batas ${id} berhasil diperbarui` });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateTelegramConfig = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      botToken,
      chatId,
      channelName,
      enabled,
      notifySiaga,
      notifyBahaya,
      notifyOffline,
      notifyBateraiLemah,
      notifySensorGagal,
      notifyNormalKembali,
      dailyReport,
      lastTestStatus,
      lastTestTime,
    } = req.body;

    const pool = db.getPool();
    let cleanBotToken = botToken ? String(botToken).trim() : '';
    const cleanChatId = chatId ? String(chatId).trim() : '';
    const cleanChannelName = channelName ? String(channelName).trim() : 'Saluran Telegram EWS';

    // Jika botToken dikirim dalam format masked atau kosong, pertahankan token riil yang ada di database
    if (cleanBotToken.includes('•') || !cleanBotToken) {
      const [existing] = await pool.query('SELECT bot_token FROM telegram_configs WHERE ews_id = ?', [id]);
      if (existing.length > 0 && existing[0].bot_token) {
        cleanBotToken = existing[0].bot_token;
      }
    }

    await pool.query(
      `INSERT INTO telegram_configs (
        ews_id, bot_token, chat_id, channel_name, enabled,
        notify_siaga, notify_bahaya, notify_offline, notify_baterai_lemah,
        notify_sensor_gagal, notify_normal_kembali, daily_report, last_test_status, last_test_time
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        bot_token = VALUES(bot_token),
        chat_id = VALUES(chat_id),
        channel_name = VALUES(channel_name),
        enabled = VALUES(enabled),
        notify_siaga = VALUES(notify_siaga),
        notify_bahaya = VALUES(notify_bahaya),
        notify_offline = VALUES(notify_offline),
        notify_baterai_lemah = VALUES(notify_baterai_lemah),
        notify_sensor_gagal = VALUES(notify_sensor_gagal),
        notify_normal_kembali = VALUES(notify_normal_kembali),
        daily_report = VALUES(daily_report),
        last_test_status = VALUES(last_test_status),
        last_test_time = VALUES(last_test_time)`,
      [
        id,
        cleanBotToken,
        cleanChatId,
        cleanChannelName,
        enabled !== undefined ? (enabled ? 1 : 0) : 1,
        notifySiaga !== undefined ? (notifySiaga ? 1 : 0) : 1,
        notifyBahaya !== undefined ? (notifyBahaya ? 1 : 0) : 1,
        notifyOffline !== undefined ? (notifyOffline ? 1 : 0) : 1,
        notifyBateraiLemah !== undefined ? (notifyBateraiLemah ? 1 : 0) : 1,
        notifySensorGagal !== undefined ? (notifySensorGagal ? 1 : 0) : 1,
        notifyNormalKembali !== undefined ? (notifyNormalKembali ? 1 : 0) : 1,
        dailyReport !== undefined ? (dailyReport ? 1 : 0) : 1,
        lastTestStatus || null,
        lastTestTime || null,
      ]
    );

    const maskedToken = cleanBotToken ? `${cleanBotToken.slice(0, 6)}••••••••${cleanBotToken.slice(-4)}` : '';

    // Broadcast pembaruan konfigurasi via WebSocket tanpa membocorkan botToken riil
    wsService.publish('ews/telegram/updated', {
      ewsId: id,
      telegramConfig: {
        ewsId: id,
        botToken: maskedToken,
        chatId: cleanChatId,
        channelName: cleanChannelName,
        enabled: Boolean(enabled),
        notifySiaga: Boolean(notifySiaga),
        notifyBahaya: Boolean(notifyBahaya),
        notifyOffline: Boolean(notifyOffline),
        notifyBateraiLemah: Boolean(notifyBateraiLemah),
        notifySensorGagal: Boolean(notifySensorGagal),
        notifyNormalKembali: Boolean(notifyNormalKembali),
        dailyReport: Boolean(dailyReport),
        lastTestStatus: lastTestStatus || null,
        lastTestTime: lastTestTime || null,
      },
    });

    return res.json({
      success: true,
      message: `Konfigurasi Telegram ${id} berhasil disimpan ke database`,
      data: {
        ewsId: id,
        botToken: maskedToken,
        hasBotToken: Boolean(cleanBotToken),
        chatId: cleanChatId,
        channelName: cleanChannelName,
      },
    });
  } catch (error) {
    console.error('Error updating telegram config:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.testTelegram = async (req, res) => {
  try {
    const { id } = req.params;
    let { botToken, chatId, message } = req.body;
    const pool = db.getPool();

    // Ambil data node EWS
    const [nodes] = await pool.query('SELECT * FROM ews_nodes WHERE id = ?', [id]);
    let ewsData = nodes[0] || { id, name: id, location: 'Stasiun Pantau' };

    // Jika botToken / chatId tidak dikirim dari form atau berbentuk masked, ambil dari DB
    if (!botToken || !chatId || botToken.includes('•')) {
      const [telegrams] = await pool.query('SELECT * FROM telegram_configs WHERE ews_id = ?', [id]);
      if (telegrams.length > 0) {
        botToken = (botToken && !botToken.includes('•')) ? botToken : telegrams[0].bot_token;
        chatId = chatId || telegrams[0].chat_id;
      }
    }

    if (!botToken || !chatId) {
      return res.status(400).json({
        success: false,
        message: 'Bot Token dan Chat ID wajib diisi sebelum melakukan pengujian pesan!',
      });
    }

    // Kirim pesan uji ke Telegram Bot API
    let result;
    if (message) {
      result = await TelegramService.sendMessage(botToken, chatId, message);
    } else {
      result = await TelegramService.sendTestMessage(botToken, chatId, {
        id: ewsData.id,
        name: ewsData.name,
        location: ewsData.location,
        sensorData: {
          pitchAngle: parseFloat(ewsData.last_pitch || 0),
          rollAngle: parseFloat(ewsData.last_roll || 0),
          soilMoisture: parseFloat(ewsData.last_soil_moisture || 0),
          rainfallRate: parseFloat(ewsData.last_rainfall_rate || 0),
          batteryVoltage: parseFloat(ewsData.last_battery_voltage || 12.6),
        },
      });
    }

    // Update status uji di database
    const nowStr = new Date().toLocaleString('id-ID');
    const testStatus = result.success ? 'success' : 'failed';

    try {
      await pool.query(
        `UPDATE telegram_configs SET last_test_status = ?, last_test_time = ? WHERE ews_id = ?`,
        [testStatus, nowStr, id]
      );
    } catch (dbErr) {
      // Abaikan jika belum ada row di telegram_configs
    }

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: result.error || 'Gagal mengirim pesan ke Telegram',
        rawError: result.rawError,
      });
    }

    return res.json({
      success: true,
      message: `Pesan uji coba berhasil terkirim ke Chat ID ${chatId}! Periksa aplikasi Telegram Anda.`,
      data: result.data,
      lastTestTime: nowStr,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.controlActuator = async (req, res) => {
  try {
    const { id } = req.params;
    const { command, type, siren, strobo, mute } = req.body;
    const pool = db.getPool();

    let newStatus = undefined;
    let sirenActive = undefined;
    let stroboActive = undefined;
    let muted = undefined;

    if (command === 'TRIGGER_ALARM') {
      newStatus = type || 'bahaya';
      sirenActive = type === 'bahaya';
      stroboActive = true;
    } else if (command === 'RESET_ALARM') {
      newStatus = 'aman';
      sirenActive = false;
      stroboActive = false;
      muted = false;
    } else if (command === 'TOGGLE_MUTE') {
      muted = Boolean(mute);
    } else if (command === 'TEST_BUZZER') {
      sirenActive = true;
    }

    // Update state di tabel ews_nodes
    await pool.query(
      `UPDATE ews_nodes SET
        status = COALESCE(?, status),
        siren_active = COALESCE(?, siren_active),
        strobo_active = COALESCE(?, strobo_active),
        muted = COALESCE(?, muted)
      WHERE id = ?`,
      [newStatus, sirenActive !== undefined ? (sirenActive ? 1 : 0) : null, stroboActive !== undefined ? (stroboActive ? 1 : 0) : null, muted !== undefined ? (muted ? 1 : 0) : null, id]
    );

    // Kirim perintah real-time via WebSocket ke ESP32 pada topic ews/{id}/command
    wsService.publish(`ews/${id}/command`, {
      command,
      payload: req.body,
      timestamp: new Date().toISOString(),
    });

    // Kirim juga event status terupdate ke browser
    wsService.publish(`ews/${id}/status`, {
      ewsId: id,
      status: newStatus,
      sirenActive,
      stroboActive,
      muted,
      timestamp: new Date().toISOString(),
    });

    return res.json({
      success: true,
      message: `Perintah ${command} berhasil dikirim ke ${id}`,
      data: { ewsId: id, command, newStatus, sirenActive, stroboActive, muted },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.createEws = async (req, res) => {
  try {
    const {
      id,
      name,
      location,
      coordinates,
      thresholds,
      telegramConfig,
    } = req.body;

    if (!id || !name) {
      return res.status(400).json({ success: false, message: 'ID dan Nama EWS wajib diisi' });
    }

    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (!isDbConnected || !pool) {
      return res.status(503).json({ success: false, message: 'Database belum terhubung' });
    }

    const [existing] = await pool.query('SELECT id FROM ews_nodes WHERE id = ?', [id]);
    if (existing.length > 0) {
      return res.status(400).json({ success: false, message: `EWS dengan ID "${id}" sudah terdaftar` });
    }

    const lat = coordinates?.lat ? parseFloat(coordinates.lat) : -6.9000;
    const lng = coordinates?.lng ? parseFloat(coordinates.lng) : 107.6200;

    await pool.query(
      `INSERT INTO ews_nodes (
        id, name, location, latitude, longitude, status,
        tilt_warning, tilt_danger, rain_warning, rain_danger,
        soil_moisture_warning, vibration_danger, battery_low_voltage,
        last_pitch, last_roll, last_soil_moisture, last_soil_temp,
        last_rainfall_rate, last_rainfall_cumulative, last_vibration,
        last_battery_voltage, last_battery_current, last_solar_current,
        last_gsm_signal, last_gsm_status, microsd_used_mb, microsd_total_mb,
        firmware_version, uptime_hours
      ) VALUES (
        ?, ?, ?, ?, ?, 'aman',
        ?, ?, ?, ?,
        ?, ?, ?,
        0.00, 0.00, 0.00, 0.00,
        0.00, 0.00, 0.00,
        0.00, 0, 0,
        0, 'offline', 0, 30400,
        'v2.4.1-ESP32-A7670C', 0
      )`,
      [
        id,
        name,
        location || 'Lokasi Baru',
        lat,
        lng,
        thresholds?.tiltWarning || 1.5,
        thresholds?.tiltDanger || 3.0,
        thresholds?.rainWarning || 20.0,
        thresholds?.rainDanger || 50.0,
        thresholds?.soilMoistureWarning || 75.0,
        thresholds?.vibrationDanger || 0.25,
        thresholds?.batteryLowVoltage || 11.8,
      ]
    );

    const tele = telegramConfig || {};
    await pool.query(
      `INSERT INTO telegram_configs (
        ews_id, bot_token, chat_id, channel_name, enabled,
        notify_siaga, notify_bahaya, notify_offline, notify_baterai_lemah,
        notify_sensor_gagal, notify_normal_kembali, daily_report, last_test_status, last_test_time
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
      [
        id,
        tele.botToken || '',
        tele.chatId || '',
        tele.channelName || `Grup Pantau ${id}`,
        tele.enabled ? 1 : 0,
        tele.notifySiaga !== false ? 1 : 0,
        tele.notifyBahaya !== false ? 1 : 0,
        tele.notifyOffline !== false ? 1 : 0,
        tele.notifyBateraiLemah !== false ? 1 : 0,
        tele.notifySensorGagal !== false ? 1 : 0,
        tele.notifyNormalKembali !== false ? 1 : 0,
        tele.dailyReport ? 1 : 0,
      ]
    );

    const [newNode] = await pool.query('SELECT * FROM ews_nodes WHERE id = ?', [id]);
    const [newTele] = await pool.query('SELECT * FROM telegram_configs WHERE ews_id = ?', [id]);
    const formatted = formatEwsNode(newNode[0], newTele[0] || null);

    wsService.publish('ews/node/created', {
      node: formatted,
      timestamp: new Date().toISOString(),
    });

    return res.status(201).json({
      success: true,
      message: `Titik EWS ${id} berhasil didaftarkan`,
      data: formatted,
    });
  } catch (error) {
    console.error('Error creating EWS:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateEws = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      id: newIdBody,
      newId,
      name,
      location,
      coordinates,
      latitude,
      longitude,
      status,
      thresholds,
      telegramConfig,
    } = req.body;

    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (!isDbConnected || !pool) {
      return res.status(503).json({ success: false, message: 'Database belum terhubung' });
    }

    const [existing] = await pool.query('SELECT * FROM ews_nodes WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: `Stasiun EWS "${id}" tidak ditemukan` });
    }

    let activeId = id;
    const targetIdCandidate = newId || (newIdBody && newIdBody !== id ? newIdBody : null);
    const requestedNewId = targetIdCandidate ? String(targetIdCandidate).trim().toUpperCase() : null;

    // Jika ada pembaruan ID stasiun EWS
    if (requestedNewId && requestedNewId !== id) {
      const [checkDuplicate] = await pool.query('SELECT id FROM ews_nodes WHERE id = ?', [requestedNewId]);
      if (checkDuplicate.length > 0) {
        return res.status(400).json({
          success: false,
          message: `EWS dengan ID baru "${requestedNewId}" sudah terdaftar`,
        });
      }

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        await connection.query('SET FOREIGN_KEY_CHECKS = 0');
        await connection.query('UPDATE ews_nodes SET id = ? WHERE id = ?', [requestedNewId, id]);
        await connection.query('UPDATE telegram_configs SET ews_id = ? WHERE ews_id = ?', [requestedNewId, id]);
        await connection.query('UPDATE telkomsel_configs SET ews_id = ? WHERE ews_id = ?', [requestedNewId, id]);
        await connection.query('UPDATE alarm_logs SET ews_id = ? WHERE ews_id = ?', [requestedNewId, id]);
        await connection.query('UPDATE ews_sensor_logs SET ews_id = ? WHERE ews_id = ?', [requestedNewId, id]);
        await connection.query('UPDATE device_command_logs SET device_id = ? WHERE device_id = ? AND device_type = ?', [requestedNewId, id, 'ews']);
        await connection.query('UPDATE users SET assigned_ews_id = ? WHERE assigned_ews_id = ?', [requestedNewId, id]);
        await connection.query('SET FOREIGN_KEY_CHECKS = 1');
        await connection.commit();
        activeId = requestedNewId;
      } catch (txErr) {
        await connection.query('SET FOREIGN_KEY_CHECKS = 1');
        await connection.rollback();
        throw txErr;
      } finally {
        connection.release();
      }
    }

    const updateFields = [];
    const updateValues = [];

    if (name !== undefined && name !== null && String(name).trim() !== '') {
      updateFields.push('name = ?');
      updateValues.push(String(name).trim());
    }

    if (location !== undefined && location !== null && String(location).trim() !== '') {
      updateFields.push('location = ?');
      updateValues.push(String(location).trim());
    }

    const lat = coordinates?.lat !== undefined ? coordinates.lat : latitude;
    if (lat !== undefined && lat !== null && !isNaN(Number(lat))) {
      updateFields.push('latitude = ?');
      updateValues.push(parseFloat(lat));
    }

    const lng = coordinates?.lng !== undefined ? coordinates.lng : longitude;
    if (lng !== undefined && lng !== null && !isNaN(Number(lng))) {
      updateFields.push('longitude = ?');
      updateValues.push(parseFloat(lng));
    }

    if (status !== undefined && status !== null) {
      updateFields.push('status = ?');
      updateValues.push(status);
    }

    // Thresholds & Calibrations
    const th = thresholds || {};
    const tiltWarning = th.tiltWarning ?? req.body.tiltWarning;
    const tiltDanger = th.tiltDanger ?? req.body.tiltDanger;
    const rainWarning = th.rainWarning ?? req.body.rainWarning;
    const rainDanger = th.rainDanger ?? req.body.rainDanger;
    const soilMoistureWarning = th.soilMoistureWarning ?? req.body.soilMoistureWarning;
    const vibrationDanger = th.vibrationDanger ?? req.body.vibrationDanger;
    const batteryLowVoltage = th.batteryLowVoltage ?? req.body.batteryLowVoltage;

    const safeTiltPitch = th.safeTiltPitch ?? req.body.safeTiltPitch ?? th.safePitch ?? req.body.safePitch;
    const safeTiltRoll = th.safeTiltRoll ?? req.body.safeTiltRoll ?? th.safeRoll ?? req.body.safeRoll;
    const tiltTolerance = th.tiltTolerance ?? req.body.tiltTolerance;
    const rainCalibPerTip = th.rainCalibPerTip ?? req.body.rainCalibPerTip;
    const safeSoilMoisture = th.safeSoilMoisture ?? req.body.safeSoilMoisture;
    const soilMoistureTolerance = th.soilMoistureTolerance ?? req.body.soilMoistureTolerance;
    const soilAdcDry = th.soilAdcDry ?? req.body.soilAdcDry;
    const soilAdcWet = th.soilAdcWet ?? req.body.soilAdcWet;
    const alarmDuration = th.alarmDuration ?? req.body.alarmDuration;
    const alarmPause = th.alarmPause ?? req.body.alarmPause;

    if (tiltWarning !== undefined && !isNaN(Number(tiltWarning))) { updateFields.push('tilt_warning = ?'); updateValues.push(parseFloat(tiltWarning)); }
    if (tiltDanger !== undefined && !isNaN(Number(tiltDanger))) { updateFields.push('tilt_danger = ?'); updateValues.push(parseFloat(tiltDanger)); }
    if (rainWarning !== undefined && !isNaN(Number(rainWarning))) { updateFields.push('rain_warning = ?'); updateValues.push(parseFloat(rainWarning)); }
    if (rainDanger !== undefined && !isNaN(Number(rainDanger))) { updateFields.push('rain_danger = ?'); updateValues.push(parseFloat(rainDanger)); }
    if (soilMoistureWarning !== undefined && !isNaN(Number(soilMoistureWarning))) { updateFields.push('soil_moisture_warning = ?'); updateValues.push(parseFloat(soilMoistureWarning)); }
    if (vibrationDanger !== undefined && !isNaN(Number(vibrationDanger))) { updateFields.push('vibration_danger = ?'); updateValues.push(parseFloat(vibrationDanger)); }
    if (batteryLowVoltage !== undefined && !isNaN(Number(batteryLowVoltage))) { updateFields.push('battery_low_voltage = ?'); updateValues.push(parseFloat(batteryLowVoltage)); }

    if (safeTiltPitch !== undefined && !isNaN(Number(safeTiltPitch))) { updateFields.push('safe_pitch = ?'); updateValues.push(parseFloat(safeTiltPitch)); }
    if (safeTiltRoll !== undefined && !isNaN(Number(safeTiltRoll))) { updateFields.push('safe_roll = ?'); updateValues.push(parseFloat(safeTiltRoll)); }
    if (tiltTolerance !== undefined && !isNaN(Number(tiltTolerance))) { updateFields.push('tilt_tolerance = ?'); updateValues.push(parseFloat(tiltTolerance)); }
    if (rainCalibPerTip !== undefined && !isNaN(Number(rainCalibPerTip))) { updateFields.push('rain_calib_per_tip = ?'); updateValues.push(parseFloat(rainCalibPerTip)); }
    if (safeSoilMoisture !== undefined && !isNaN(Number(safeSoilMoisture))) { updateFields.push('safe_soil_moisture = ?'); updateValues.push(parseFloat(safeSoilMoisture)); }
    if (soilMoistureTolerance !== undefined && !isNaN(Number(soilMoistureTolerance))) { updateFields.push('soil_moisture_tolerance = ?'); updateValues.push(parseFloat(soilMoistureTolerance)); }
    if (soilAdcDry !== undefined && !isNaN(Number(soilAdcDry))) { updateFields.push('soil_adc_dry = ?'); updateValues.push(parseInt(soilAdcDry, 10)); }
    if (soilAdcWet !== undefined && !isNaN(Number(soilAdcWet))) { updateFields.push('soil_adc_wet = ?'); updateValues.push(parseInt(soilAdcWet, 10)); }
    if (alarmDuration !== undefined && !isNaN(Number(alarmDuration))) { updateFields.push('alarm_duration = ?'); updateValues.push(parseInt(alarmDuration, 10)); }
    if (alarmPause !== undefined && !isNaN(Number(alarmPause))) { updateFields.push('alarm_pause = ?'); updateValues.push(parseInt(alarmPause, 10)); }

    if (updateFields.length > 0) {
      updateValues.push(activeId);
      await pool.query(
        `UPDATE ews_nodes SET ${updateFields.join(', ')} WHERE id = ?`,
        updateValues
      );
    }

    // Telegram configuration if provided
    const tele = telegramConfig || (
      req.body.botToken !== undefined || req.body.chatId !== undefined || req.body.channelName !== undefined
        ? req.body
        : null
    );

    if (tele) {
      const cleanBotToken = tele.botToken !== undefined ? String(tele.botToken).trim() : null;
      const cleanChatId = tele.chatId !== undefined ? String(tele.chatId).trim() : null;
      const cleanChannelName = tele.channelName !== undefined ? String(tele.channelName).trim() : null;
      const teleEnabled = tele.enabled !== undefined ? (tele.enabled ? 1 : 0) : null;
      const nSiaga = tele.notifySiaga !== undefined ? (tele.notifySiaga ? 1 : 0) : null;
      const nBahaya = tele.notifyBahaya !== undefined ? (tele.notifyBahaya ? 1 : 0) : null;
      const nOffline = tele.notifyOffline !== undefined ? (tele.notifyOffline ? 1 : 0) : null;
      const nBatLemah = tele.notifyBateraiLemah !== undefined ? (tele.notifyBateraiLemah ? 1 : 0) : null;
      const nSensorGagal = tele.notifySensorGagal !== undefined ? (tele.notifySensorGagal ? 1 : 0) : null;
      const nNormal = tele.notifyNormalKembali !== undefined ? (tele.notifyNormalKembali ? 1 : 0) : null;
      const dReport = tele.dailyReport !== undefined ? (tele.dailyReport ? 1 : 0) : null;

      await pool.query(
        `INSERT INTO telegram_configs (
          ews_id, bot_token, chat_id, channel_name, enabled,
          notify_siaga, notify_bahaya, notify_offline, notify_baterai_lemah,
          notify_sensor_gagal, notify_normal_kembali, daily_report
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          bot_token = COALESCE(?, bot_token),
          chat_id = COALESCE(?, chat_id),
          channel_name = COALESCE(?, channel_name),
          enabled = COALESCE(?, enabled),
          notify_siaga = COALESCE(?, notify_siaga),
          notify_bahaya = COALESCE(?, notify_bahaya),
          notify_offline = COALESCE(?, notify_offline),
          notify_baterai_lemah = COALESCE(?, notify_baterai_lemah),
          notify_sensor_gagal = COALESCE(?, notify_sensor_gagal),
          notify_normal_kembali = COALESCE(?, notify_normal_kembali),
          daily_report = COALESCE(?, daily_report)`,
        [
          activeId,
          cleanBotToken ?? '',
          cleanChatId ?? '',
          cleanChannelName ?? `Grup Pantau ${activeId}`,
          teleEnabled ?? 1,
          nSiaga ?? 1,
          nBahaya ?? 1,
          nOffline ?? 1,
          nBatLemah ?? 1,
          nSensorGagal ?? 1,
          nNormal ?? 1,
          dReport ?? 0,
          cleanBotToken,
          cleanChatId,
          cleanChannelName,
          teleEnabled,
          nSiaga,
          nBahaya,
          nOffline,
          nBatLemah,
          nSensorGagal,
          nNormal,
          dReport,
        ]
      );
    }

    // Ambil data terbaru dari database
    const [updatedNodes] = await pool.query('SELECT * FROM ews_nodes WHERE id = ?', [activeId]);
    const [updatedTelegrams] = await pool.query('SELECT * FROM telegram_configs WHERE ews_id = ?', [activeId]);
    const [updatedTelkomsels] = await pool.query('SELECT * FROM telkomsel_configs WHERE ews_id = ?', [activeId]);

    const formatted = formatEwsNode(
      updatedNodes[0],
      updatedTelegrams[0] || null,
      updatedTelkomsels[0] || null
    );

    // Broadcast ke WebSocket (Web dashboard & ESP32)
    wsService.publish('ews/node/updated', {
      node: formatted,
      oldId: id,
      newId: activeId,
      timestamp: new Date().toISOString(),
    });

    if (thresholds || req.body.tiltWarning !== undefined || req.body.rainWarning !== undefined) {
      wsService.publish(`ews/${activeId}/command`, {
        command: 'SET_THRESHOLDS',
        ewsId: activeId,
        thresholds: formatted.thresholds,
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      message: `Konfigurasi stasiun EWS ${activeId} berhasil diperbarui`,
      data: formatted,
      oldId: id !== activeId ? id : undefined,
    });
  } catch (error) {
    console.error('Error updating EWS:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteEws = async (req, res) => {
  try {
    const { id } = req.params;
    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (!isDbConnected || !pool) {
      return res.status(503).json({ success: false, message: 'Database belum terhubung' });
    }

    await pool.query('DELETE FROM telegram_configs WHERE ews_id = ?', [id]);
    await pool.query('DELETE FROM telkomsel_configs WHERE ews_id = ?', [id]);
    await pool.query('DELETE FROM alarm_logs WHERE ews_id = ?', [id]);
    await pool.query('DELETE FROM ews_sensor_logs WHERE ews_id = ?', [id]);
    await pool.query('DELETE FROM ews_nodes WHERE id = ?', [id]);

    wsService.publish('ews/node/deleted', {
      ewsId: id,
      timestamp: new Date().toISOString(),
    });

    return res.json({ success: true, message: `Stasiun EWS ${id} berhasil dihapus` });
  } catch (error) {
    console.error('Error deleting EWS:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};


// ============================================================================
// TELKOMSEL MONITORING CONTROLLERS
// ============================================================================

exports.requestTelkomselOtp = async (req, res) => {
  try {
    const { id } = req.params;
    const { phoneNumber } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ success: false, message: 'Nomor HP Telkomsel harus diisi' });
    }

    console.log(`[Telkomsel] Mengirimkan OTP untuk alat ${id} (No: ${phoneNumber})...`);
    const authData = await telkomselService.requestOtp(phoneNumber);

    // Simpan sesi pending OTP di memory
    telkomselService.pendingOtpMap.set(id, {
      authData,
      phoneNumber,
      requestedAt: Date.now(),
    });

    return res.json({
      success: true,
      message: `Kode OTP berhasil dikirimkan via SMS ke ${phoneNumber}. Silakan periksa SMS masuk.`,
      data: {
        ewsId: id,
        phoneNumber,
        formattedPhone: authData.formattedPhone,
      },
    });
  } catch (error) {
    console.error('[Telkomsel] Gagal request OTP:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.verifyTelkomselOtp = async (req, res) => {
  try {
    const { id } = req.params;
    const { otp } = req.body;

    if (!otp) {
      return res.status(400).json({ success: false, message: 'Kode OTP harus diisi' });
    }

    const pending = telkomselService.pendingOtpMap.get(id);
    if (!pending || !pending.authData) {
      return res.status(400).json({
        success: false,
        message: 'Sesi OTP tidak ditemukan atau telah kedaluwarsa. Silakan minta kirim OTP ulang.',
      });
    }

    console.log(`[Telkomsel] Memverifikasi OTP untuk alat ${id}...`);
    const tokens = await telkomselService.submitOtp(pending.authData, otp);

    console.log(`[Telkomsel] OTP Terverifikasi! Mengambil info kuota & pulsa...`);
    const status = await telkomselService.fetchFullTelkomselStatus(tokens);

    const pool = db.getPool();
    await pool.query(
      `INSERT INTO telkomsel_configs (
        ews_id, phone_number, msisdn, access_token, refresh_token, id_token,
        balance, balance_unit, expired_date, subscription_type, quota_data, last_synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        phone_number = VALUES(phone_number),
        msisdn = VALUES(msisdn),
        access_token = VALUES(access_token),
        refresh_token = VALUES(refresh_token),
        id_token = VALUES(id_token),
        balance = VALUES(balance),
        balance_unit = VALUES(balance_unit),
        expired_date = VALUES(expired_date),
        subscription_type = VALUES(subscription_type),
        quota_data = VALUES(quota_data),
        last_synced_at = NOW()`,
      [
        id,
        pending.phoneNumber,
        tokens.msisdn,
        tokens.access_token || '',
        tokens.refresh_token || '',
        tokens.id_token || '',
        status.balance || 0,
        status.balanceUnit || 'IDR',
        status.expiredDate || null,
        status.subscriptionType || 'PraBayar',
        JSON.stringify(status),
      ]
    );

    // Hapus pending OTP
    telkomselService.pendingOtpMap.delete(id);

    const formattedConfig = {
      ewsId: id,
      phoneNumber: pending.phoneNumber,
      msisdn: tokens.msisdn,
      balance: parseFloat(status.balance || 0),
      balanceUnit: status.balanceUnit || 'IDR',
      expiredDate: status.expiredDate || null,
      subscriptionType: status.subscriptionType || 'PraBayar',
      quotaData: status,
      lastSyncedAt: new Date().toISOString(),
      isConnected: true,
    };

    // Broadcast WebSocket pembaruan ke frontend
    wsService.publish('ews/telkomsel/updated', {
      ewsId: id,
      telkomselConfig: formattedConfig,
    });
    wsService.publish(`ews/${id}/telkomsel`, {
      ewsId: id,
      telkomselConfig: formattedConfig,
    });

    return res.json({
      success: true,
      message: `Nomor Telkomsel ${pending.phoneNumber} berhasil dihubungkan ke alat ${id}!`,
      data: formattedConfig,
      telkomselConfig: formattedConfig,
    });
  } catch (error) {
    console.error('[Telkomsel] Gagal verifikasi OTP:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.refreshTelkomselQuota = async (req, res) => {
  try {
    const { id } = req.params;
    const pool = db.getPool();

    const [rows] = await pool.query('SELECT * FROM telkomsel_configs WHERE ews_id = ?', [id]);
    if (!rows || rows.length === 0 || !rows[0].access_token) {
      return res.status(404).json({
        success: false,
        message: 'Nomor Telkomsel belum dihubungkan pada alat ini.',
      });
    }

    const row = rows[0];
    const tokens = {
      msisdn: row.msisdn,
      access_token: row.access_token,
      refresh_token: row.refresh_token,
      id_token: row.id_token,
    };

    console.log(`[Telkomsel] Memperbarui kuota untuk alat ${id} (${row.phone_number})...`);
    const status = await telkomselService.fetchFullTelkomselStatus(tokens);

    await pool.query(
      `UPDATE telkomsel_configs SET
        access_token = ?,
        refresh_token = ?,
        id_token = ?,
        balance = ?,
        balance_unit = ?,
        expired_date = ?,
        subscription_type = ?,
        quota_data = ?,
        last_synced_at = NOW()
      WHERE ews_id = ?`,
      [
        tokens.access_token || row.access_token,
        tokens.refresh_token || row.refresh_token,
        tokens.id_token || row.id_token,
        status.balance || 0,
        status.balanceUnit || 'IDR',
        status.expiredDate || null,
        status.subscriptionType || 'PraBayar',
        JSON.stringify(status),
        id,
      ]
    );

    const formattedConfig = {
      ewsId: id,
      phoneNumber: row.phone_number,
      msisdn: row.msisdn,
      balance: parseFloat(status.balance || 0),
      balanceUnit: status.balanceUnit || 'IDR',
      expiredDate: status.expiredDate || null,
      subscriptionType: status.subscriptionType || 'PraBayar',
      quotaData: status,
      lastSyncedAt: new Date().toISOString(),
      isConnected: true,
    };

    // Broadcast update
    wsService.publish('ews/telkomsel/updated', {
      ewsId: id,
      telkomselConfig: formattedConfig,
    });
    wsService.publish(`ews/${id}/telkomsel`, {
      ewsId: id,
      telkomselConfig: formattedConfig,
    });

    return res.json({
      success: true,
      message: 'Data kuota dan pulsa Telkomsel berhasil diperbarui',
      data: formattedConfig,
      telkomselConfig: formattedConfig,
    });
  } catch (error) {
    console.error('[Telkomsel] Gagal refresh kuota:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteTelkomselConfig = async (req, res) => {
  try {
    const { id } = req.params;
    const pool = db.getPool();

    await pool.query('DELETE FROM telkomsel_configs WHERE ews_id = ?', [id]);

    const formattedConfig = {
      ewsId: id,
      phoneNumber: '',
      msisdn: '',
      balance: 0,
      balanceUnit: 'IDR',
      expiredDate: null,
      subscriptionType: 'PraBayar',
      quotaData: null,
      lastSyncedAt: null,
      isConnected: false,
    };

    wsService.publish('ews/telkomsel/updated', {
      ewsId: id,
      telkomselConfig: formattedConfig,
    });
    wsService.publish(`ews/${id}/telkomsel`, {
      ewsId: id,
      telkomselConfig: formattedConfig,
    });

    return res.json({
      success: true,
      message: `Nomor Telkomsel pada alat ${id} berhasil diputuskan`,
      data: formattedConfig,
    });
  } catch (error) {
    console.error('[Telkomsel] Gagal menghapus config:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Unduh rekaman data sensor (.CSV) dari penyimpanan ESP32 (MicroSD / Internal SPIFFS)
 * dengan fallback otomatis ke database server jika alat offline.
 */
exports.downloadDeviceStorage = async (req, res) => {
  try {
    const { id } = req.params;
    const { source = '' } = req.query; // 'sd', 'internal', 'spiffs', or '' (auto)
    const pool = db.getPool();

    let ipAddress = null;
    if (pool && db.getIsConnected()) {
      const [rows] = await pool.query('SELECT ip_address FROM ews_nodes WHERE id = ?', [id]);
      if (rows.length > 0 && rows[0].ip_address) {
        ipAddress = rows[0].ip_address;
      }
    }

    // Validasi format IPv4 dan proteksi SSRF (cegah akses ke 127.0.0.1, 169.254.x.x cloud metadata)
    const isValidIpv4 = (ip) => {
      if (!ip || typeof ip !== 'string') return false;
      const parts = ip.trim().split('.');
      if (parts.length !== 4) return false;
      return parts.every((p) => {
        const n = parseInt(p, 10);
        return !isNaN(n) && n >= 0 && n <= 255 && String(n) === p;
      });
    };

    const isSafeDeviceIp = (ip) => {
      if (!isValidIpv4(ip)) return false;
      const clean = ip.trim();
      if (clean.startsWith('127.') || clean.startsWith('169.254.') || clean === '0.0.0.0' || clean === '255.255.255.255') {
        return false;
      }
      return true;
    };

    // Jika alamat IP perangkat tersedia dan lolos validasi keamanan
    if (ipAddress && isSafeDeviceIp(ipAddress)) {
      const queryParam = source ? `?source=${encodeURIComponent(source)}` : '';
      const espUrl = `http://${ipAddress}/download_telemetry${queryParam}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000); // 4 detik timeout

      try {
        const espRes = await fetch(espUrl, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (espRes.ok) {
          const contentType = espRes.headers.get('content-type') || 'text/csv; charset=utf-8';
          const suffix = source ? `_${source}` : '';
          const filename = `telemetri_${id}${suffix}.csv`;

          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

          const arrayBuffer = await espRes.arrayBuffer();
          return res.status(200).send(Buffer.from(arrayBuffer));
        }
      } catch (fetchErr) {
        clearTimeout(timeoutId);
        console.warn(`[STORAGE PROXY] Tidak dapat mengunduh langsung dari ESP32 (${ipAddress}): ${fetchErr.message}. Beralih ke database server.`);
      }
    }

    // Fallback: Jika ESP32 tidak dapat diakses langsung via IP, unduh dari database server
    const fallbackParams = new URLSearchParams({ ewsId: id });
    if (req.query.startDate) fallbackParams.set('startDate', String(req.query.startDate));
    if (req.query.endDate) fallbackParams.set('endDate', String(req.query.endDate));
    return res.redirect(`/api/logs/export/csv?${fallbackParams.toString()}`);
  } catch (error) {
    console.error('Error in downloadDeviceStorage:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

