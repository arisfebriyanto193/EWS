import { EWSNode, PestTrapNode, AlarmLog, UserAccount, TelegramConfig, TelkomselConfig } from '../types';

// Konfigurasi Base URL API
const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api';

function getAuthHeader(): Record<string, string> {
  const token = localStorage.getItem('ews_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function parseJsonResponse<T = any>(res: Response, defaultErrorMsg: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  let data: any = null;
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    if (data && data.message) {
      throw new Error(data.message);
    }
    const text = await res.text().catch(() => '');
    const match = text.match(/<pre>(.*?)<\/pre>/i) || text.match(/<title>(.*?)<\/title>/i);
    const serverErr = match ? match[1] : (text.slice(0, 120).trim() || res.statusText);
    throw new Error(serverErr ? `Server (${res.status}): ${serverErr}` : `${defaultErrorMsg} (HTTP ${res.status})`);
  }

  if (data === null) {
    throw new Error(`${defaultErrorMsg}: Respon server tidak valid`);
  }

  return data;
}

export const api = {
  // 1. Auth: Login dengan 1 akun administrator
  async login(username: string, password: string):Promise<{ success: boolean; token: string; user: UserAccount; message?: string }> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await parseJsonResponse(res, 'Gagal masuk ke sistem');
    return data;
  },

  // Verifikasi sesi login yang tersimpan
  async getMe(): Promise<{ success: boolean; user: UserAccount }> {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: { ...getAuthHeader() },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Sesi telah kedaluwarsa');
    }
    return data;
  },

  // Perbarui profil pengguna
  async updateProfile(payload: { fullName: string; department?: string }): Promise<{ success: boolean; message: string; user: UserAccount }> {
    const res = await fetch(`${API_BASE}/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal memperbarui profil');
    }
    return data;
  },

  // Ganti kata sandi
  async changePassword(payload: { oldPassword: string; newPassword: string }): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${API_BASE}/auth/change-password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengubah kata sandi');
    }
    return data;
  },

  // 2. EWS Nodes
  async getEwsNodes(): Promise<EWSNode[]> {
    const res = await fetch(`${API_BASE}/ews`);
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengambil data titik EWS');
    }
    return data.data;
  },

  async createEws(payload: Partial<EWSNode>): Promise<EWSNode> {
    const res = await fetch(`${API_BASE}/ews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ success: boolean; data: EWSNode; message?: string }>(
      res,
      'Gagal menambahkan stasiun EWS baru'
    );
    if (!data.success) {
      throw new Error(data.message || 'Gagal menambahkan stasiun EWS baru');
    }
    return data.data;
  },

  async updateEws(id: string, payload: Partial<EWSNode> & { newId?: string }): Promise<EWSNode> {
    const res = await fetch(`${API_BASE}/ews/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ success: boolean; data: EWSNode; message?: string }>(
      res,
      'Gagal memperbarui konfigurasi EWS'
    );
    if (!data.success) {
      throw new Error(data.message || 'Gagal memperbarui konfigurasi EWS');
    }
    return data.data;
  },

  async deleteEws(id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/ews/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeader() },
    });
    const data = await parseJsonResponse<{ success: boolean; message?: string }>(
      res,
      'Gagal menghapus stasiun EWS'
    );
    if (!data.success) {
      throw new Error(data.message || 'Gagal menghapus stasiun EWS');
    }
  },

  async controlEws(id: string, payload: { command: string; type?: string; siren?: boolean; strobo?: boolean; mute?: boolean; [key: string]: any }): Promise<void> {
    const res = await fetch(`${API_BASE}/ews/${id}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengirim instruksi ke titik EWS');
    }
  },

  async updateEwsThresholds(id: string, thresholds: EWSNode['thresholds']): Promise<void> {
    const res = await fetch(`${API_BASE}/ews/${id}/thresholds`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(thresholds),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal memperbarui ambang batas');
    }
  },

  async updateTelegramConfig(id: string, config: TelegramConfig): Promise<void> {
    const res = await fetch(`${API_BASE}/ews/${id}/telegram`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal memperbarui konfigurasi Telegram');
    }
  },

  async testTelegramConfig(
    id: string,
    payload: { botToken?: string; chatId?: string; message?: string }
  ): Promise<{ success: boolean; message: string; lastTestTime?: string }> {
    const res = await fetch(`${API_BASE}/ews/${id}/telegram/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengirim pesan uji ke Telegram');
    }
    return data;
  },

    // 2.2. Telkomsel SIM & Quota Monitoring
  async requestTelkomselOtp(
    id: string,
    phoneNumber: string
  ): Promise<{ success: boolean; message: string; data?: any }> {
    const res = await fetch(`${API_BASE}/ews/${id}/telkomsel/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ phoneNumber }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengirim OTP Telkomsel');
    }
    return data;
  },

  async verifyTelkomselOtp(
    id: string,
    phoneNumber: string,
    otp: string
  ): Promise<{ success: boolean; message: string; telkomselConfig: TelkomselConfig }> {
    const res = await fetch(`${API_BASE}/ews/${id}/telkomsel/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ phoneNumber, otp }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal memverifikasi OTP Telkomsel');
    }
    return {
      ...data,
      telkomselConfig: data.telkomselConfig || data.data,
    };
  },

  async refreshTelkomselQuota(
    id: string
  ): Promise<{ success: boolean; message: string; telkomselConfig: TelkomselConfig }> {
    const res = await fetch(`${API_BASE}/ews/${id}/telkomsel/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal memperbarui kuota Telkomsel');
    }
    return {
      ...data,
      telkomselConfig: data.telkomselConfig || data.data,
    };
  },

  async deleteTelkomselConfig(
    id: string
  ): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${API_BASE}/ews/${id}/telkomsel`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal menghapus sesi Telkomsel');
    }
    return data;
  },

  // 3. Pest Traps
  async getPestTraps(): Promise<PestTrapNode[]> {
    const res = await fetch(`${API_BASE}/traps`);
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengambil data perangkap hama');
    }
    return data.data;
  },

  async createTrap(trapData: Partial<PestTrapNode>): Promise<PestTrapNode> {
    const res = await fetch(`${API_BASE}/traps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(trapData),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal menambahkan perangkap hama');
    }
    return data.data;
  },

  async updateTrap(id: string, trapData: Partial<PestTrapNode>): Promise<PestTrapNode> {
    const res = await fetch(`${API_BASE}/traps/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(trapData),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal memperbarui perangkap hama');
    }
    return data.data;
  },

  async deleteTrap(id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/traps/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeader() },
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal menghapus perangkap hama');
    }
  },

  async controlTrap(
    id: string,
    payload: {
      mode?: string;
      uvLedStatus?: boolean;
      blowerStatus?: boolean;
      status?: string;
      activePreset?: number;
      startTime?: string;
      endTime?: string;
      ledRotationInterval?: number;
      manualIntervalMin?: number;
      manualDurationSec?: number;
      sensorCooldownSec?: number;
      distThresholdMm?: number;
      distMinMm?: number;
      blowerMode?: 'sensor' | 'time';
      ledRunning?: boolean;
      ledColor?: string;
      presets?: any[];
      command?: string;
    }
  ): Promise<PestTrapNode> {
    const res = await fetch(`${API_BASE}/traps/${id}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengirim kontrol ke perangkap hama');
    }
    return data.data;
  },

  async controlPestTrap(
    id: string,
    payload: {
      mode?: string;
      uvLedStatus?: boolean;
      blowerStatus?: boolean;
      status?: string;
      activePreset?: number;
      startTime?: string;
      endTime?: string;
      ledRotationInterval?: number;
      manualIntervalMin?: number;
      manualDurationSec?: number;
      sensorCooldownSec?: number;
      distThresholdMm?: number;
      distMinMm?: number;
      ledColor?: string;
      presets?: any[];
      command?: string;
    }
  ): Promise<PestTrapNode> {
    return this.controlTrap(id, payload);
  },

  // 3.2 Battery History (Grafik Tegangan Baterai per Trap)
  async getBatteryHistory(
    id: string,
    options?: { hours?: number; days?: number }
  ): Promise<{ voltage: number; solarCurrent: number; timestamp: string }[]> {
    const q = new URLSearchParams();
    if (options?.hours) q.append('hours', options.hours.toString());
    if (options?.days) q.append('days', options.days.toString());
    const res = await fetch(`${API_BASE}/traps/${id}/battery-history?${q.toString()}`);
    const data = await res.json();
    if (!res.ok || !data.success) {
      return [];
    }
    return data.data || [];
  },

  // 4. Alarm History
  async getAlarmLogs(): Promise<AlarmLog[]> {
    const res = await fetch(`${API_BASE}/alarms?limit=50`);
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengambil riwayat alarm');
    }
    return data.data;
  },

  async acknowledgeAlarm(id: string, note: string, author: string): Promise<AlarmLog> {
    const res = await fetch(`${API_BASE}/alarms/${id}/acknowledge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ note, author }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Gagal mengonfirmasi alarm');
    }
    return data.data;
  },

  // 5. Sensor Telemetry Logs
  async getSensorLogs(ewsId?: string, limit = 50): Promise<any[]> {
    try {
      const q = new URLSearchParams();
      if (ewsId) q.append('ewsId', ewsId);
      q.append('limit', limit.toString());
      const res = await fetch(`${API_BASE}/logs/sensor?${q.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        return [];
      }
      return data.data || [];
    } catch {
      return [];
    }
  },

  // 6. Download Storage & Telemetry CSV
  getDownloadStorageUrl(
    id: string,
    source: 'sd' | 'internal' | 'auto' = 'auto',
    options?: { startDate?: string; endDate?: string }
  ): string {
    const q = new URLSearchParams();
    if (source && source !== 'auto') q.set('source', source);
    if (options?.startDate) q.set('startDate', options.startDate);
    if (options?.endDate) q.set('endDate', options.endDate);
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('ews_token');
      if (token) q.set('token', token);
    }
    const qs = q.toString();
    return `${API_BASE}/ews/${id}/download-storage${qs ? `?${qs}` : ''}`;
  },

  getExportCsvUrl(
    ewsId?: string,
    options?: { startDate?: string; endDate?: string }
  ): string {
    const q = new URLSearchParams();
    if (ewsId && ewsId !== 'all') q.set('ewsId', ewsId);
    if (options?.startDate) q.set('startDate', options.startDate);
    if (options?.endDate) q.set('endDate', options.endDate);
    const qs = q.toString();
    return `${API_BASE}/logs/export/csv${qs ? `?${qs}` : ''}`;
  },

  async getExportSummary(options?: {
    ewsId?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<{
    success: boolean;
    count: number;
    earliestDate: string | null;
    latestDate: string | null;
    earliestWib: string | null;
    latestWib: string | null;
  }> {
    const q = new URLSearchParams();
    if (options?.ewsId && options.ewsId !== 'all') q.set('ewsId', options.ewsId);
    if (options?.startDate) q.set('startDate', options.startDate);
    if (options?.endDate) q.set('endDate', options.endDate);
    const qs = q.toString();
    const res = await fetch(`${API_BASE}/logs/export/summary${qs ? `?${qs}` : ''}`);
    const data = await parseJsonResponse<{
      success: boolean;
      count: number;
      earliestDate: string | null;
      latestDate: string | null;
      earliestWib: string | null;
      latestWib: string | null;
      message?: string;
    }>(res, 'Gagal memuat ringkasan data ekspor');
    return data;
  },
};

