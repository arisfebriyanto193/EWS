/**
 * Utility untuk konversi dan format zona waktu Waktu Indonesia Barat (WIB, UTC+7 / Asia/Jakarta)
 * Format standar: "tanggal-bulan-tahun terus jam" (DD-MM-YYYY HH:mm:ss WIB atau DD-MM-YYYY HH:mm WIB)
 */

function getWibParts(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return null;

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(d);
  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  return {
    day: map.day,
    month: map.month,
    year: map.year,
    hour: map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Format tanggal ke format WIB: "DD-MM-YYYY HH:mm:ss WIB" atau "DD-MM-YYYY HH:mm WIB"
 * Contoh: "19-10-2026 01:05:00 WIB"
 */
function formatWib(dateInput, includeSeconds = true) {
  const p = getWibParts(dateInput);
  if (!p) return '-';
  const timeStr = includeSeconds ? `${p.hour}:${p.minute}:${p.second}` : `${p.hour}:${p.minute}`;
  return `${p.day}-${p.month}-${p.year} ${timeStr} WIB`;
}

/**
 * Interval 5 menit (300.000 ms)
 * Aligned ke jam genap: :00, :05, :10, :15, :20, :25, :30, :35, :40, :45, :50, :55
 */
const FIVE_MINUTES_MS = 5 * 60 * 1000;

function get5MinuteSlot(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const timeMs = d.getTime();
  const slotIndex = Math.floor(timeMs / FIVE_MINUTES_MS);
  const slotDate = new Date(slotIndex * FIVE_MINUTES_MS);
  return {
    slotIndex,
    slotDate,
    formattedWib: formatWib(slotDate, false),
    formattedWibFull: formatWib(slotDate, true),
  };
}

/**
 * Mengurai string tanggal/waktu input (format YYYY-MM-DD atau ISO) dalam zona waktu WIB (UTC+7).
 * Untuk input tanggal YYYY-MM-DD:
 * - isEnd = false -> awal hari (00:00:00.000+07:00)
 * - isEnd = true  -> akhir hari (23:59:59.999+07:00)
 */
function parseWibDateInput(dateStr, isEnd = false) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // Format YYYY-MM-DD -> gunakan batas awal/akhir hari WIB (+07:00)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const timeSuffix = isEnd ? 'T23:59:59.999+07:00' : 'T00:00:00.000+07:00';
    const d = new Date(`${trimmed}${timeSuffix}`);
    return isNaN(d.getTime()) ? null : d;
  }

  // Format YYYY-MM-DD HH:mm(:ss) tanpa zona waktu -> anggap WIB
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed)) {
    const normalized = trimmed.replace(' ', 'T');
    const d = new Date(`${normalized}+07:00`);
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(trimmed);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Mengembalikan rentang Date { start, end } atau { error } jika input tidak valid.
 */
function parseDateRange(startDate, endDate) {
  let start = null;
  let end = null;

  if (startDate !== undefined && startDate !== null && String(startDate).trim() !== '') {
    start = parseWibDateInput(String(startDate), false);
    if (!start) {
      return { error: 'Format tanggal awal (startDate) tidak valid. Gunakan format YYYY-MM-DD.' };
    }
  }

  if (endDate !== undefined && endDate !== null && String(endDate).trim() !== '') {
    end = parseWibDateInput(String(endDate), true);
    if (!end) {
      return { error: 'Format tanggal akhir (endDate) tidak valid. Gunakan format YYYY-MM-DD.' };
    }
  }

  if (start && end && start.getTime() > end.getTime()) {
    return { error: 'Tanggal awal tidak boleh lebih besar dari tanggal akhir.' };
  }

  return { start, end };
}

/**
 * Format tanggal ke format YYYY-MM-DD dalam zona waktu WIB (Asia/Jakarta)
 */
function formatWibIsoDate(dateInput) {
  const p = getWibParts(dateInput);
  if (!p) return null;
  return `${p.year}-${p.month}-${p.day}`;
}

module.exports = {
  getWibParts,
  formatWib,
  formatWibIsoDate,
  parseWibDateInput,
  parseDateRange,
  get5MinuteSlot,
  FIVE_MINUTES_MS,
};
