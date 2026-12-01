'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { EWSNode } from '../types';
import { api } from '../services/api';
import {
  Download,
  HardDrive,
  Database,
  ExternalLink,
  Wifi,
  X,
  Calendar,
  Cpu,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';

interface DownloadStorageModalProps {
  ews?: EWSNode | null;
  ewsNodes?: EWSNode[];
  isOpen: boolean;
  onClose: () => void;
}

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

function getTodayWibIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatDisplayDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}-${m}-${y}`;
}

function countDaysInclusive(startIso: string, endIso: string): number | null {
  if (!startIso || !endIso || startIso > endIso) return null;
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
}

export const DownloadStorageModal: React.FC<DownloadStorageModalProps> = ({
  ews = null,
  ewsNodes = [],
  isOpen,
  onClose,
}) => {
  const [mounted, setMounted] = useState(false);

  const todayWib = useMemo(() => getTodayWibIso(), []);
  const [selectedEwsId, setSelectedEwsId] = useState<string>(ews?.id || 'all');
  const [preset, setPreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    count: number;
    earliestDate: string | null;
    latestDate: string | null;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Sinkronkan stasiun terpilih saat modal dibuka
  useEffect(() => {
    if (isOpen) {
      setSelectedEwsId(ews?.id || 'all');
    }
  }, [isOpen, ews?.id]);

  // Handle ESC key & lock body scroll while modal is active
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  const isDateRangeInvalid = Boolean(startDate && endDate && startDate > endDate);

  // Ambil ringkasan jumlah data dan rentang tanggal yang tersedia di server
  useEffect(() => {
    if (!isOpen || isDateRangeInvalid) return;

    let cancelled = false;
    setSummaryLoading(true);
    setSummaryError(null);

    api
      .getExportSummary({
        ewsId: selectedEwsId,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      })
      .then((res) => {
        if (cancelled) return;
        setSummary({
          count: res.count,
          earliestDate: res.earliestDate,
          latestDate: res.latestDate,
        });
      })
      .catch((err: any) => {
        if (cancelled) return;
        setSummary(null);
        setSummaryError(err?.message || 'Gagal memeriksa jumlah data di server');
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedEwsId, startDate, endDate, isDateRangeInvalid]);

  if (!isOpen || !mounted) return null;

  const activeEws: EWSNode | null =
    ews || ewsNodes.find((node) => node.id === selectedEwsId) || null;

  const applyPreset = (nextPreset: DatePreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (nextPreset === 'today') {
      setStartDate(todayWib);
      setEndDate(todayWib);
    } else if (nextPreset === '7d') {
      setStartDate(shiftIsoDate(todayWib, -6));
      setEndDate(todayWib);
    } else if (nextPreset === '30d') {
      setStartDate(shiftIsoDate(todayWib, -29));
      setEndDate(todayWib);
    } else if (nextPreset === 'month') {
      setStartDate(`${todayWib.slice(0, 7)}-01`);
      setEndDate(todayWib);
    }
  };

  const handleStartDateChange = (val: string) => {
    setPreset('custom');
    setStartDate(val);
  };

  const handleEndDateChange = (val: string) => {
    setPreset('custom');
    setEndDate(val);
  };

  const ipAddress =
    activeEws?.sensorData?.ipAddress && activeEws.sensorData.ipAddress !== '0.0.0.0'
      ? activeEws.sensorData.ipAddress
      : null;

  const dateFilterOptions = {
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  };

  // Endpoint URL
  const downloadEspAutoUrl = activeEws
    ? api.getDownloadStorageUrl(activeEws.id, 'auto', dateFilterOptions)
    : '#';
  const downloadEspSdUrl = activeEws
    ? api.getDownloadStorageUrl(activeEws.id, 'sd', dateFilterOptions)
    : '#';
  const downloadEspInternalUrl = activeEws
    ? api.getDownloadStorageUrl(activeEws.id, 'internal', dateFilterOptions)
    : '#';
  const downloadServerDbUrl = api.getExportCsvUrl(selectedEwsId, dateFilterOptions);

  // Link IP Langsung (jika satu jaringan lokal / hotspot)
  const directEspAutoUrl = ipAddress ? `http://${ipAddress}/download_telemetry` : null;
  const directEspWebUrl = ipAddress ? `http://${ipAddress}/` : null;

  const selectedDaysCount =
    startDate && endDate ? countDaysInclusive(startDate, endDate) : null;

  const rangeLabel = (() => {
    if (isDateRangeInvalid) return 'Rentang tanggal tidak valid';
    if (!startDate && !endDate) return 'Semua Hari (Tanpa Filter Tanggal)';
    if (startDate && endDate) {
      if (startDate === endDate) {
        return `1 Hari (${formatDisplayDate(startDate)})`;
      }
      return `${selectedDaysCount ?? ''} Hari (${formatDisplayDate(startDate)} s/d ${formatDisplayDate(endDate)})`;
    }
    if (startDate) return `Mulai ${formatDisplayDate(startDate)} s/d Sekarang`;
    return `Awal Data s/d ${formatDisplayDate(endDate)}`;
  })();

  const presetItems: { id: DatePreset; label: string }[] = [
    { id: 'all', label: 'Semua Hari' },
    { id: 'today', label: 'Hari Ini' },
    { id: '7d', label: '7 Hari' },
    { id: '30d', label: '30 Hari' },
    { id: 'month', label: 'Bulan Ini' },
    { id: 'custom', label: 'Custom' },
  ];

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] z-10">
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#0b0f19]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>Unduh Data Telemetri (.CSV)</span>
                <span className="text-xs px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/50 font-mono font-bold">
                  {selectedEwsId === 'all' ? 'SEMUA EWS' : selectedEwsId}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pilih rentang tanggal (custom hari) dan sumber data yang ingin diunduh
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Pemilih Titik EWS (Jika dibuka dari Overview / multi-node) */}
          {!ews && ewsNodes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-2">
              <label
                htmlFor="export-ews-select"
                className="text-xs font-bold text-slate-700 dark:text-slate-200 block"
              >
                Pilih Titik Pantau EWS
              </label>
              <select
                id="export-ews-select"
                value={selectedEwsId}
                onChange={(e) => setSelectedEwsId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0b0f19] border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Semua Titik EWS ({ewsNodes.length} Perangkat)</option>
                {ewsNodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.id} &mdash; {node.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Status Singkat Perangkat (Jika ada EWS spesifik) */}
          {activeEws && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 mb-1">
                  <HardDrive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span className="font-medium">MicroSD Alat:</span>
                </div>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {((activeEws.sensorData?.microSdStorageUsedMb || 0) / 1024).toFixed(1)} GB / 32 GB
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 mb-1">
                  <Cpu className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span className="font-medium">Flash Internal:</span>
                </div>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  6.18 MB (SPIFFS)
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 mb-1">
                  <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-medium">IP ESP32:</span>
                </div>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200 truncate block">
                  {ipAddress || 'Offline / Tersembunyi'}
                </span>
              </div>
            </div>
          )}

          {/* FILTER RENTANG TANGGAL CUSTOM */}
          <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/30 dark:bg-indigo-950/20 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Filter Rentang Hari / Tanggal (WIB)
                </h4>
              </div>
              {(startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset ke Semua Hari</span>
                </button>
              )}
            </div>

            {/* Preset Cepat */}
            <div className="flex flex-wrap gap-1.5">
              {presetItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPreset(item.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    preset === item.id
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Input Tanggal Custom Dari - Sampai */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="download-start-date"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Dari Tanggal
                </label>
                <input
                  id="download-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0b0f19] border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="download-end-date"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Sampai Tanggal
                </label>
                <input
                  id="download-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0b0f19] border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Status / Ringkasan Rentang Terpilih */}
            <div className="pt-2 border-t border-indigo-200/70 dark:border-indigo-900/40 flex flex-col gap-1.5 text-[11px]">
              {isDateRangeInvalid ? (
                <div className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Tanggal awal tidak boleh lebih besar dari tanggal akhir.</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Rentang dipilih: <strong className="text-slate-900 dark:text-white">{rangeLabel}</strong>
                    </span>
                    <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                      {summaryLoading
                        ? 'Menghitung data...'
                        : summary
                        ? `${summary.count.toLocaleString('id-ID')} baris data`
                        : summaryError
                        ? 'Preview tidak tersedia'
                        : '-'}
                    </span>
                  </div>

                  {summary?.earliestDate && summary?.latestDate && (
                    <div className="flex items-center justify-between flex-wrap gap-2 text-slate-500 dark:text-slate-400">
                      <span>
                        Histori tersedia di server:{' '}
                        <strong className="font-mono text-slate-700 dark:text-slate-300">
                          {formatDisplayDate(summary.earliestDate)} s/d {formatDisplayDate(summary.latestDate)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPreset('custom');
                          setStartDate(summary.earliestDate!);
                          setEndDate(summary.latestDate!);
                        }}
                        className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                      >
                        Pakai seluruh rentang tersedia
                      </button>
                    </div>
                  )}

                  {!summaryLoading && summary && summary.count === 0 && (
                    <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Belum ada data telemetri pada rentang tanggal tersebut.</span>
                    </div>
                  )}

                  {!summaryLoading && summary && summary.count > 0 && (
                    <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Siap diunduh (maks. 100.000 baris per unduhan).</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* DUA PILIHAN UTAMA: DATABASE SERVER vs FILE ESP32 */}
          <div className="space-y-4 pt-1">
            {/* PILIHAN 1 / UTAMA: DATA DARI DATABASE SERVER */}
            <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/40 bg-blue-50/30 dark:bg-blue-950/20 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/80 text-blue-800 dark:text-blue-200">
                        Database Server
                      </span>
                      <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        Unduh Data Sesuai Tanggal Pilihan (DB Cloud)
                      </h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      Mengambil histori data telemetri{' '}
                      <strong>{selectedEwsId === 'all' ? 'seluruh stasiun EWS' : selectedEwsId}</strong>{' '}
                      dari database server MySQL sesuai rentang tanggal yang Anda tentukan di atas.
                    </p>
                  </div>
                </div>
              </div>

              {/* Tombol Aksi Database Server */}
              <div className="pt-2 border-t border-blue-200 dark:border-blue-900/40 flex flex-wrap items-center justify-between gap-2">
                {isDateRangeInvalid ? (
                  <button
                    type="button"
                    disabled
                    className="px-4 py-2 rounded-xl bg-slate-300 dark:bg-slate-700 text-slate-500 dark:text-slate-400 text-xs font-bold flex items-center gap-2 cursor-not-allowed"
                  >
                    <Download className="w-4 h-4" />
                    <span>Perbaiki Rentang Tanggal</span>
                  </button>
                ) : (
                  <a
                    href={downloadServerDbUrl}
                    download
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 transition-all shadow-xs"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Data dari DB (.CSV)</span>
                  </a>
                )}

                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {rangeLabel}
                </span>
              </div>
            </div>

            {/* PILIHAN 2: FILE DARI ESP32 (jika memilih node spesifik) */}
            {activeEws && (
              <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/20 dark:bg-emerald-950/20 shadow-xs space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Cpu className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-300">
                          Perangkat Langsung
                        </span>
                        <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                          Unduh File Langsung dari Alat ESP32
                        </h4>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                        Mengambil file <code>.CSV</code> fisik asli dari <strong>MicroSD Card</strong> atau{' '}
                        <strong>Flash Internal (SPIFFS 6.18MB)</strong>. Jika alat offline, server otomatis mengalihkan ke data DB sesuai rentang tanggal pilihan Anda.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Tombol Aksi ESP32 */}
                <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-800/40 flex flex-wrap items-center gap-2">
                  <a
                    href={downloadEspAutoUrl}
                    download
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 transition-all shadow-xs"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh File ESP32 (Otomatis)</span>
                  </a>

                  <a
                    href={downloadEspSdUrl}
                    download
                    className="px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    title="Unduh spesifik dari MicroSD Card"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>Khusus MicroSD</span>
                  </a>

                  <a
                    href={downloadEspInternalUrl}
                    download
                    className="px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    title="Unduh spesifik dari Flash Internal SPIFFS"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>Khusus Internal Flash</span>
                  </a>

                  {directEspAutoUrl && (
                    <a
                      href={directEspAutoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs"
                      title={`Akses langsung via IP Lokal (${directEspAutoUrl})`}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Akses Cepat Web Panel Internal ESP32 jika Satu WiFi */}
          {directEspWebUrl && (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <ExternalLink className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span className="text-slate-600 dark:text-slate-300">
                  Panel Lokal ESP32:{' '}
                  <code className="text-blue-600 dark:text-blue-400 font-mono font-bold">
                    {directEspWebUrl}
                  </code>
                </span>
              </div>
              <a
                href={directEspWebUrl}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                Buka Panel &rarr;
              </a>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f19] flex items-center justify-between gap-2">
          <span className="text-xs text-slate-400">
            Format: Tanggal (DD-MM-YYYY HH:mm:ss WIB), Nilai Sensor
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
