const db = require('../database/db');
const TelemetryService = require('../services/telemetryService');
const wsService = require('../services/websocketService');
const { formatWib, formatWibIsoDate, parseDateRange } = require('../utils/dateUtils');

/**
 * Helper bersama untuk menyusun klausa WHERE filter ewsId dan rentang tanggal WIB.
 */
function buildSensorLogWhereClause({ ewsId, startDate, endDate }) {
  const { start, end, error } = parseDateRange(startDate, endDate);
  if (error) {
    return { error };
  }

  let whereSql = 'WHERE 1=1';
  const params = [];

  if (ewsId && String(ewsId).trim() !== '' && String(ewsId).toLowerCase() !== 'all') {
    whereSql += ' AND ews_id = ?';
    params.push(String(ewsId).trim());
  }
  if (start) {
    whereSql += ' AND created_at >= ?';
    params.push(start);
  }
  if (end) {
    whereSql += ' AND created_at <= ?';
    params.push(end);
  }

  return { whereSql, params, start, end };
}

exports.getSensorLogs = async (req, res) => {
  try {
    const { ewsId, startDate, endDate, limit = 100, page = 1 } = req.query;
    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (!isDbConnected || !pool) {
      return res.status(503).json({ success: false, message: 'Database belum terhubung' });
    }

    const filter = buildSensorLogWhereClause({ ewsId, startDate, endDate });
    if (filter.error) {
      return res.status(400).json({ success: false, message: filter.error });
    }

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 5000);
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const offset = (parsedPage - 1) * parsedLimit;

    const sql = `SELECT * FROM ews_sensor_logs ${filter.whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    const params = [...filter.params, parsedLimit, offset];

    const [rows] = await pool.query(sql, params);

    const formattedData = rows.map((r) => ({
      ...r,
      created_at_wib: formatWib(r.created_at, false),
      created_at_wib_full: formatWib(r.created_at, true),
    }));

    return res.json({
      success: true,
      count: formattedData.length,
      page: parsedPage,
      limit: parsedLimit,
      data: formattedData,
    });
  } catch (error) {
    console.error('Error querying sensor logs:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getTrapLogs = async (req, res) => {
  try {
    const { trapId, limit = 100 } = req.query;
    const pool = db.getPool();

    let sql = 'SELECT * FROM pest_trap_logs WHERE 1=1';
    const params = [];

    if (trapId) {
      sql += ' AND trap_id = ?';
      params.push(trapId);
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(parseInt(limit, 10));

    const [rows] = await pool.query(sql, params);
    return res.json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getSensorExportSummary = async (req, res) => {
  try {
    const { ewsId, startDate, endDate } = req.query;
    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (!isDbConnected || !pool) {
      return res.status(503).json({ success: false, message: 'Database belum terhubung' });
    }

    const filter = buildSensorLogWhereClause({ ewsId, startDate, endDate });
    if (filter.error) {
      return res.status(400).json({ success: false, message: filter.error });
    }

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM ews_sensor_logs ${filter.whereSql}`,
      filter.params
    );

    const stationFilter = buildSensorLogWhereClause({ ewsId });
    const [rangeRows] = await pool.query(
      `SELECT MIN(created_at) AS min_date, MAX(created_at) AS max_date FROM ews_sensor_logs ${stationFilter.whereSql}`,
      stationFilter.params
    );

    const minDate = rangeRows[0]?.min_date || null;
    const maxDate = rangeRows[0]?.max_date || null;

    return res.json({
      success: true,
      count: Number(countRows[0]?.total || 0),
      earliestDate: minDate ? formatWibIsoDate(minDate) : null,
      latestDate: maxDate ? formatWibIsoDate(maxDate) : null,
      earliestWib: minDate ? formatWib(minDate, false) : null,
      latestWib: maxDate ? formatWib(maxDate, false) : null,
    });
  } catch (error) {
    console.error('Error querying export summary:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.exportSensorCsv = async (req, res) => {
  try {
    const { ewsId, startDate, endDate } = req.query;
    const pool = db.getPool();
    const isDbConnected = db.getIsConnected();

    if (!isDbConnected || !pool) {
      return res.status(503).json({ success: false, message: 'Database belum terhubung' });
    }

    const filter = buildSensorLogWhereClause({ ewsId, startDate, endDate });
    if (filter.error) {
      return res.status(400).json({ success: false, message: filter.error });
    }

    const MAX_EXPORT_ROWS = 100000;
    const sql = `SELECT * FROM ews_sensor_logs ${filter.whereSql} ORDER BY created_at ASC LIMIT ?`;
    const [rows] = await pool.query(sql, [...filter.params, MAX_EXPORT_ROWS]);

    // Generate CSV Header (Waktu WIB: DD-MM-YYYY HH:mm:ss WIB)
    let csv = '\uFEFFID,Titik EWS,Waktu (WIB),Pitch (°),Roll (°),Kelembapan (%),Suhu (°C),Curah Hujan (mm/h),Akumulasi Hujan (mm),Getaran (g),Tegangan Aki (V),Arus Aki (mA),Arus Solar (mA),GSM RSSI (dBm),Status GSM\n';

    rows.forEach((r) => {
      const line = [
        r.id,
        r.ews_id,
        `"${formatWib(r.created_at, true)}"`,
        r.pitch_angle,
        r.roll_angle,
        r.soil_moisture,
        r.soil_temperature,
        r.rainfall_rate,
        r.rainfall_cumulative,
        r.vibration_level,
        r.battery_voltage,
        r.battery_current,
        r.solar_current,
        r.gsm_signal_dbm,
        r.gsm_status,
      ].join(',');
      csv += line + '\n';
    });

    const sanitizeToken = (val) => String(val).replace(/[^a-zA-Z0-9_-]/g, '');
    const safeEws = ewsId && String(ewsId).toLowerCase() !== 'all' ? sanitizeToken(ewsId) : 'all';
    let rangeTag = '';
    if (startDate || endDate) {
      const startPart = startDate ? sanitizeToken(startDate) : 'awal';
      const endPart = endDate ? sanitizeToken(endDate) : 'sekarang';
      rangeTag = `_${startPart}_sd_${endPart}`;
    } else {
      rangeTag = `_${Date.now()}`;
    }

    const filename = `telemetri_${safeEws}${rangeTag}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csv);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// HTTP Fallback jika ESP32 mengirim telemetri via HTTP POST
exports.postEwsTelemetryHttp = async (req, res) => {
  try {
    const { ewsId, sensorData } = req.body;
    if (!ewsId || !sensorData) {
      return res.status(400).json({ success: false, message: 'ewsId dan sensorData wajib diisi' });
    }

    const processed = await TelemetryService.processEwsTelemetry(ewsId, sensorData);

    // Broadcast ke WebSocket subscriber
    wsService.publish(`ews/${ewsId}/telemetry`, processed);

    return res.json({ success: true, message: 'Data telemetri berhasil diterima dan diproses', data: processed });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.postTrapTelemetryHttp = async (req, res) => {
  try {
    const { trapId, trapData } = req.body;
    if (!trapId || !trapData) {
      return res.status(400).json({ success: false, message: 'trapId dan trapData wajib diisi' });
    }

    const processed = await TelemetryService.processTrapTelemetry(trapId, trapData);
    wsService.publish(`traps/${trapId}/telemetry`, processed);

    return res.json({ success: true, message: 'Data perangkap hama berhasil diproses', data: processed });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
