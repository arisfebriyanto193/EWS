'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { EWSNode, UserAccount } from '../types';
import { api } from '../services/api';
import {
  Wrench,
  Battery,
  Compass,
  Droplets,
  CloudRain,
  Activity,
  HardDrive,
  Wifi,
  Clock,
  ShieldAlert,
  Search,
  RefreshCw,
  ExternalLink,
  Cpu,
  Volume2,
  ClipboardCheck,
  RotateCcw,
  CircuitBoard,
  Info,
} from 'lucide-react';

interface TroubleshootViewProps {
  ewsNodes: EWSNode[];
  currentUser: UserAccount | null;
  onRequireLogin?: (notice?: string) => void;
}

type GuideCategory = 'all' | 'power' | 'sensors' | 'storage_rtc' | 'network_relay';

interface TroubleshootItem {
  id: string;
  category: Exclude<GuideCategory, 'all'>;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  symptom: string;
  pinsOrAddr: string;
  causes: string[];
  steps: string[];
}

interface AnomalyCodeInfo {
  code: string;
  status: 'aman' | 'siaga' | 'bahaya' | 'baterai_lemah';
  title: string;
  trigger: string;
  relayBehavior: string;
  action: string;
}

interface PinMappingItem {
  gpio: string;
  schematicNet: string;
  component: string;
  busProtocol: string;
  notes: string;
}

interface ChecklistItem {
  id: string;
  group: string;
  label: string;
  target: string;
}

const ANOMALY_CODES: AnomalyCodeInfo[] = [
  {
    code: 'OK',
    status: 'aman',
    title: 'Normal / Aman',
    trigger: 'Semua parameter sensor berada dalam rentang aman EEPROM.',
    relayBehavior: 'Relay GPIO 46 OFF',
    action: 'Tidak perlu tindakan darurat; lakukan pemantauan rutin.',
  },
  {
    code: 'A1',
    status: 'baterai_lemah',
    title: 'Baterai / Sensor Daya Lemah',
    trigger: 'Tegangan aki <= 0.5V (terputus) atau < batteryLowVoltage (default 11.8V).',
    relayBehavior: 'Relay Sirine & Strobo WAJIB OFF (proteksi aki, kecuali forceAlarmOnLowBatt aktif)',
    action: 'Periksa tegangan aki dengan multimeter, sekring, panel surya 30Wp, modul INA219/INA226 (0x40), atau divider 11:4 di GPIO 14.',
  },
  {
    code: 'A2',
    status: 'bahaya',
    title: 'Kemiringan Lereng Ekstrem (Bahaya)',
    trigger: 'Simpangan Pitch atau Roll terhadap titik aman >= tiltDanger (default 10.0°).',
    relayBehavior: 'Relay GPIO 46 ON (siklus bunyi alarmDuration / jeda alarmPause)',
    action: 'Verifikasi kondisi fisik tiang & lereng. Jika tiang bergeser bukan karena longsor, lakukan kalibrasi ulang Titik Aman di web.',
  },
  {
    code: 'A3',
    status: 'siaga',
    title: 'Kemiringan Lereng Waspada (Siaga)',
    trigger: 'Simpangan Pitch atau Roll >= tiltWarning (default 5.0°).',
    relayBehavior: 'Relay Lapangan OFF (peringatan Web & Telegram saja)',
    action: 'Pantau tren grafik kemiringan dan cek kekencangan baut braket MPU-6050 pada box panel.',
  },
  {
    code: 'A4',
    status: 'bahaya',
    title: 'Curah Hujan Ekstrem (Bahaya)',
    trigger: 'Laju curah hujan rolling 60 menit >= rainDanger (default 50.0 mm/jam).',
    relayBehavior: 'Relay GPIO 46 ON 1x siklus (jika tanpa gerakan tanah), lalu diam hingga 20 menit hujan reda',
    action: 'Pastikan corong tipping bucket tidak tersumbat dan reed switch GPIO 10 tidak mengalami bouncing/short.',
  },
  {
    code: 'A5',
    status: 'siaga',
    title: 'Curah Hujan Lebat (Siaga)',
    trigger: 'Laju curah hujan rolling 60 menit >= rainWarning (default 20.0 mm/jam).',
    relayBehavior: 'Relay Lapangan OFF (peringatan Web & Telegram)',
    action: 'Pantau akumulasi harian & kelembapan tanah karena potensi jenuh air meningkat.',
  },
  {
    code: 'A6',
    status: 'bahaya',
    title: 'Getaran Gempa / Pergerakan Tanah (Bahaya)',
    trigger: 'Getaran >= 2x vibrationDanger ATAU >= vibrationDanger selama >= 2 siklus berturut-turut (>= 4 detik).',
    relayBehavior: 'Relay GPIO 46 ON (siklus aktif-jeda berkelanjutan)',
    action: 'Periksa potensi pergerakan tanah di lokasi. Jika sering false-trigger tanpa gempa, atur trimpot sensitivitas modul 801S.',
  },
  {
    code: 'A7',
    status: 'siaga',
    title: 'Kelembapan Tanah Kritis / Jenuh Air',
    trigger: 'Kelembapan >= soilMoistureWarning (75%) atau > safeSoilMoisture + soilMoistureTolerance.',
    relayBehavior: 'Relay Lapangan OFF (peringatan Web & Telegram)',
    action: 'Periksa drainase sekitar sensor tanah atau cek kalibrasi ADC Kering/Basah (soilAdcDry=3300, soilAdcWet=1200).',
  },
  {
    code: 'A8',
    status: 'siaga',
    title: 'Getaran Sesaat Terdeteksi (Filter Persistensi)',
    trigger: 'Lonjakan getaran siklus ke-1 >= vibrationDanger (default 0.25g) yang belum bertahan 2 siklus.',
    relayBehavior: 'Relay Lapangan DIJAMIN OFF (anti false-alarm senggolan/kendaraan)',
    action: 'Umumnya akibat ketukan boks, hewan, atau angin kencang. Jika muncul terlalu sering, kecilkan sensitivitas modul 801S.',
  },
];

const TROUBLESHOOT_GUIDES: TroubleshootItem[] = [
  {
    id: 'batt-zero',
    category: 'power',
    severity: 'critical',
    title: 'Tegangan Aki Terbaca 0.00V (Kode A1)',
    symptom: 'Dashboard menampilkan 0.00V dan status baterai_lemah meskipun aki terpasang.',
    pinsOrAddr: 'INA219/226 (0x40) GPIO 14 (SDA), GPIO 13 (SCL) / Divider GPIO 14',
    causes: [
      'Sekring (fuse) utama aki putus atau kabel positif/negatif dari aki ke header J3 longgar.',
      'Modul INA219/INA226 tidak merespons di alamat I2C 0x40 dan resistor pembagi tegangan 11:4 tidak terpasang.',
      'Aki mengalami deep-discharge sehingga tegangan riil jatuh jauh di bawah ambang baca.',
    ],
    steps: [
      'Ukur langsung tegangan terminal aki dengan multimeter DC (normal penuh ~12.6V–13.4V, batas lemah 11.8V).',
      'Periksa konektor header J3 INA serta kabel SDA (GPIO 14) & SCL (GPIO 13); firmware otomatis mencoba pin terbalik jika tertukar.',
      'Jika menggunakan fallback resistor pembagi 11:4 tanpa INA, pastikan titik tengah R1 (11) & R2 (4) terhubung baik ke GPIO 14 dan GND bersama.',
    ],
  },
  {
    id: 'batt-09v',
    category: 'power',
    severity: 'warning',
    title: 'Tegangan Aki Terbaca ~0.8V–1.0V (Fallback Divider)',
    symptom: 'Tanpa modul INA219/226, tegangan terbaca tetap di kisaran ~0.9V padahal aki 12V penuh.',
    pinsOrAddr: 'GPIO 14 (ADC2_CH3, Rasio Divider Default 3.75x)',
    causes: [
      'Jalur GPIO 14 mengalami pull-down / floating (~0.2V x 3.75 = ~0.75–0.9V) karena resistor R1 dari +Aki putus atau solderan dingin.',
      'Nilai kalibrasi battDividerRatio di NVS berubah dari rasio fisik resistor ((R1+R2)/R2 = 3.75).',
    ],
    steps: [
      'Ukur tegangan tepat di pin GPIO 14 terhadap GND saat aki terhubung (seharusnya ~3.2V untuk aki 12V dengan divider 11:4).',
      'Jika di GPIO 14 terukur ~0.2V, periksa resistor R1 (jalur +Aki) dan solderan header J3.',
      'Jika di GPIO 14 sudah ~3.2V tetapi pembacaan salah, periksa/atur ulang rasio divider (battRatio) melalui Web Server lokal ESP32.',
    ],
  },
  {
    id: 'relay-locked',
    category: 'network_relay',
    severity: 'warning',
    title: 'Sirine & Strobo Tidak Mau Menyala Saat Uji / Bahaya',
    symptom: 'Status sudah bahaya atau tombol Uji Sirine ditekan, namun sirine/strobo tetap mati.',
    pinsOrAddr: 'GPIO 46 (PIN_RELAY_ALARM, Active-HIGH)',
    causes: [
      'Proteksi Baterai Lemah aktif: lastBattVoltage < batteryLowVoltage (default 11.8V) dan forceAlarmOnLowBatt = false.',
      'Pada kondisi SIAGA (A3/A5/A7/A8), firmware memang mengunci relay tetap OFF (hanya peringatan Web & Telegram).',
      'Pada kasus hujan ekstrem saja (A4) tanpa gerakan tanah, sirine hanya berbunyi 1x siklus lalu dikunci OFF hingga 20 menit hujan reda.',
      'Power supply 12V ke relay putus atau pin GPIO 46 ke driver relay longgar.',
    ],
    steps: [
      'Cek tegangan aki terbaca di dashboard: pastikan >= 11.8V (atau aktifkan opsi Paksa Alarm Saat Baterai Lemah jika darurat).',
      'Pastikan status bukan SIAGA atau BATERAI_LEMAH karena keduanya sengaja mematikan relay di firmware.',
      'Periksa catu daya 12V ke koil/beban relay sirine-strobo serta indikator LED pada modul relay saat GPIO 46 bernilai HIGH.',
    ],
  },
  {
    id: 'mpu-zero',
    category: 'sensors',
    severity: 'critical',
    title: 'Sudut Pitch & Roll Selalu 0.00° / Tidak Merespons',
    symptom: 'Nilai Pitch dan Roll diam di 0.00° walaupun box sensor dimiringkan.',
    pinsOrAddr: 'MPU-6050 (0x68) pada GPIO 11 (SDA) & GPIO 12 (SCL)',
    causes: [
      'MPU-6050 gagal merespons I2C di alamat 0x68 saat boot (mpuAvailable = false).',
      'Kabel SDA (GPIO 11) atau SCL (GPIO 12) putus/terbalik, atau catu daya 3.3V modul MPU-6050 mati.',
      'Bus I2C terkunci (SDA stuck LOW) sebelum reboot.',
    ],
    steps: [
      'Lihat layar OLED saat booting: cek apakah tertulis "MPU6050 : OK" atau "TDK ADA".',
      'Periksa konektor U4 pada pin GPIO 11 (SDA), GPIO 12 (SCL), VCC 3.3V, dan GND.',
      'Lakukan Restart ESP32 setelah perbaikan kabel agar initMPU6050() membangunkan register 0x6B dari sleep mode.',
    ],
  },
  {
    id: 'soil-fallback',
    category: 'sensors',
    severity: 'warning',
    title: 'Kelembapan Tanah Terkunci di ~42.5% (Nilai Fallback)',
    symptom: 'Kelembapan tanah terus berada di angka 41.5% – 43.5% dan tidak berubah saat disiram/dikeringkan.',
    pinsOrAddr: 'GPIO 17 (ADC2_CH6, Header J1.1 A0)',
    causes: [
      'Firmware mendeteksi ADC Raw > 4050 (kabel probe terputus / rangkaian terbuka) atau ADC Raw < 50 (jalur sinyal short ke GND).',
      'Sensor kelembapan tanah tidak mendapat suplai 3.3V / 5V atau korosi berat pada elektroda probe.',
    ],
    steps: [
      'Buka Web Server lokal ESP32 (/api/live) untuk melihat nilai soilAdcRaw.',
      'Jika ADC Raw > 4050: periksa kabel sinyal GPIO 17 dan VCC sensor tanah yang mungkin putus atau oksidasi.',
      'Jika ADC Raw < 50: periksa apakah ada air masuk ke konektor probe yang menyebabkan short ke GND.',
      'Setelah probe normal, kalibrasi ulang soilAdcDry (default 3300) dan soilAdcWet (default 1200).',
    ],
  },
  {
    id: 'rain-stuck',
    category: 'sensors',
    severity: 'warning',
    title: 'Curah Hujan Tidak Menghitung atau Naik Terus Tanpa Hujan',
    symptom: 'Tip hujan selalu 0 meski corong dituangi air, atau angka tip melonjak sendiri.',
    pinsOrAddr: 'GPIO 10 (PIN_RAIN_DIGITAL, INPUT_PULLUP, Debounce 150ms)',
    causes: [
      'Reed switch pada tipping bucket macet/kotor atau kabel ke GPIO 10 putus (pin selalu HIGH).',
      'Kabel sensor short ke GND atau terkena interferensi EMI sehingga pin terus terbaca LOW.',
      'Jungkitan mekanik terhalang daun, lumpur, atau sarang serangga di dalam corong rain gauge.',
    ],
    steps: [
      'Periksa status logika GPIO 10 di OLED saat boot: kondisi standby normal harus "HIGH (OK)". Jika "LOW (AKTIF)" terus, periksa reed switch/kabel.',
      'Buka penutup tipping bucket, bersihkan corong dan pastikan sendok jungkit bergerak bebas tanpa gesekan.',
      'Uji jungkit manual 1x: pastikan total curah hujan bertambah 0.70 mm (sesuai rainCalibPerTip).',
    ],
  },
  {
    id: 'vib-false',
    category: 'sensors',
    severity: 'info',
    title: 'Sering Muncul Kode A8 (Getaran Sesaat) Saat Tidak Ada Gempa',
    symptom: 'Status sesekali berubah menjadi SIAGA (A8) lalu kembali aman sendiri.',
    pinsOrAddr: 'GPIO 7 (PIN_VIB_SIG, Shock Sensor 801S, Filter ISR 5000µs)',
    causes: [
      'Potensiometer sensitivitas modul 801S terlalu sensitif sehingga menangkap getaran angin pada tiang atau kendaraan lewat.',
      'Baut dudukan boks longgar sehingga tiang bergetar saat tertiup angin kencang.',
    ],
    steps: [
      'Catatan: Kode A8 hanya peringatan web (relay sirine tetap OFF) berkat filter persistensi >= 2 siklus.',
      'Putar perlahan potensiometer biru pada modul 801S untuk menurunkan sensitivitas pegas mekanik.',
      'Kencangkan pemasangan boks panel pada tiang penyangga.',
    ],
  },
  {
    id: 'sd-rtc-fail',
    category: 'storage_rtc',
    severity: 'warning',
    title: 'MicroSD Tidak Terbaca atau Waktu Log Menampilkan BOOT+...',
    symptom: 'Penyimpanan jatuh ke Flash Internal SPIFFS, atau timestamp CSV tercatat BOOT+0h00m.',
    pinsOrAddr: 'MicroSD SPI (MOSI:4, SCK:5, CS:6, MISO:2) & RTC DS3231 (0x68, SDA:15, SCL:16)',
    causes: [
      'Kartu MicroSD tidak terformat FAT32, pin slot microSD berkarat, atau kartu longgar akibat getaran.',
      'Baterai koin CR2032 pada modul RTC DS3231 habis sehingga waktu reset saat listrik padam dan WiFi belum tersambung NTP.',
      'Kabel I2C DS3231 (GPIO 15/16) terlepas.',
    ],
    steps: [
      'Cek info status di OLED / endpoint lokal /api/storage_info. Selama SPIFFS aktif (~6MB), data tetap aman direkam tiap 5 menit.',
      'Bersihkan kontak kuningan MicroSD dengan contact cleaner dan pastikan format kartu adalah FAT32 (kapasitas <= 32GB disarankan).',
      'Ganti baterai CR2032 modul DS3231 jika jam kembali ke tahun lama saat tidak ada WiFi, lalu hubungkan WiFi agar NTP (GMT+7 WIB) otomatis sinkron.',
    ],
  },
  {
    id: 'wifi-offline',
    category: 'network_relay',
    severity: 'warning',
    title: 'Perangkat Offline di Dashboard / Masuk Mode SoftAP Darurat',
    symptom: 'Status node menjadi offline di web (> 6 menit tidak kirim data) atau SSID AP ESP32 muncul.',
    pinsOrAddr: 'WiFi Check tiap 30 detik • Port 80 Web Lokal • WebSocket SSL wss://be-ews.qbyte.web.id:443/ws',
    causes: [
      'Router/modem WiFi lapangan kehilangan koneksi atau SSID/password berubah.',
      'Sinyal WiFi RSSI terlalu lemah (<= -85 dBm) sehingga koneksi WebSocket sering terputus.',
      'Catatan normal: Jika tidak ada yang membuka web dashboard, ESP32 memang mengirim setiap 5 menit (mode hemat daya), bukan setiap 3 detik.',
    ],
    steps: [
      'Jika WiFi terputus, sambungkan HP/laptop ke WiFi SoftAP ESP32 dengan password default "ewsconfig2026".',
      'Buka browser ke IP SoftAP (umumnya http://192.168.4.1/) untuk cek status live, ubah SSID/password WiFi, atau uji koneksi ulang.',
      'Pastikan sinyal WiFi di lokasi minimal lebih baik dari -80 dBm agar handshake WebSocket SSL stabil.',
    ],
  },
];

const PIN_MAPPINGS: PinMappingItem[] = [
  {
    gpio: 'GPIO 46',
    schematicNet: 'IN2 (Relay)',
    component: 'Relay Sirine 12V + Strobo',
    busProtocol: 'Digital Output (Active-HIGH)',
    notes: 'Dikunci OFF otomatis jika aki < 11.8V (kecuali override).',
  },
  {
    gpio: 'GPIO 14 / 13',
    schematicNet: 'SDA2 / SCL2 (J3)',
    component: 'INA219 / INA226 (atau Divider 11:4)',
    busProtocol: 'I2C 0x40 / Fallback ADC2_CH3',
    notes: 'Jika INA 0x40 absen, GPIO 14 di-reset dari I2C ke ADC pembagi 3.75x.',
  },
  {
    gpio: 'GPIO 11 / 12',
    schematicNet: 'SDAMpu / SCLMpu (U4)',
    component: 'Inclinometer MPU-6050',
    busProtocol: 'I2C (0x68, 100kHz)',
    notes: 'Bus terisolasi dari RTC DS3231 agar alamat 0x68 tidak bentrok.',
  },
  {
    gpio: 'GPIO 15 / 16',
    schematicNet: 'SDAds / SCLds',
    component: 'RTC DS3231 High-Precision',
    busProtocol: 'I2C (0x68, 100kHz)',
    notes: 'Otomatis deteksi pin tertukar + I2C bus recovery; sinkron ke NTP WIB.',
  },
  {
    gpio: 'GPIO 8 (18) / 9',
    schematicNet: 'SDAoled / SCLoled (J5)',
    component: 'OLED SH1106 1.3" 128x64',
    busProtocol: 'I2C (0x3C / 0x3D, 400kHz)',
    notes: 'SDA utama GPIO 8, otomatis fallback ke GPIO 18 jika tidak merespons.',
  },
  {
    gpio: 'GPIO 17',
    schematicNet: 'Ktanah (J1.1 A0)',
    component: 'Sensor Kelembapan Tanah',
    busProtocol: 'Analog ADC2_CH6 (12-bit)',
    notes: 'Dry=3300, Wet=1200; raw >4050 atau <50 memicu fallback ~42.5%.',
  },
  {
    gpio: 'GPIO 10',
    schematicNet: 'Dhujan (H2)',
    component: 'Rain Gauge Tipping Bucket',
    busProtocol: 'Digital Interrupt (PULL-UP)',
    notes: 'Standby HIGH; 0.70 mm/tip; reset akumulasi harian 00:00 WIB (NVS).',
  },
  {
    gpio: 'GPIO 7',
    schematicNet: 'Dgetar (SENSOR1)',
    component: 'Sensor Getaran Shock 801S',
    busProtocol: 'Digital Interrupt (5ms lock)',
    notes: '0.02g/pulsa; filter persistensi A8 (1x) -> A6 (>=2 siklus).',
  },
  {
    gpio: 'GPIO 4 / 5 / 6 / 2',
    schematicNet: 'MOSI / SCK / CS / MISO (U5)',
    component: 'Modul MicroSD Card',
    busProtocol: 'SPI Bus (4 MHz)',
    notes: 'Auto-prune FIFO >5MB; jika absen fallback ke SPIFFS internal (~6MB).',
  },
];

const MAINTENANCE_CHECKLIST: ChecklistItem[] = [
  {
    id: 'chk-batt',
    group: 'Daya & Panel Surya',
    label: 'Ukur tegangan terminal aki VRLA 12V & bandingkan dengan pembacaan INA/Divider di web',
    target: 'Ideal >= 12.2V (Cut-off 11.8V)',
  },
  {
    id: 'chk-solar',
    group: 'Daya & Panel Surya',
    label: 'Bersihkan kaca panel surya 30Wp dari debu, lumut, atau bayangan daun & cek arus pengisian',
    target: 'Solar mA positif saat siang',
  },
  {
    id: 'chk-divider',
    group: 'Daya & Panel Surya',
    label: 'Periksa kekencangan kabel header J3 (GPIO 13/14) agar tidak muncul pembacaan 0.00V atau ~0.9V',
    target: 'Konektor kencang & bebas korosi',
  },
  {
    id: 'chk-mpu',
    group: 'Sensor Geoteknik',
    label: 'Periksa posisi boks & braket sensor MPU-6050 (GPIO 11/12); pastikan OLED menampilkan MPU6050 : OK',
    target: 'Pitch & Roll stabil di kisaran acuan aman',
  },
  {
    id: 'chk-soil',
    group: 'Sensor Geoteknik',
    label: 'Cek probe sensor kelembapan tanah (GPIO 17) dari korosi & pastikan nilai tidak terkunci di ~42.5%',
    target: 'ADC 1200–3300 responsif terhadap kelembapan',
  },
  {
    id: 'chk-rain',
    group: 'Sensor Geoteknik',
    label: 'Bersihkan corong tipping bucket & uji jungkit manual 1–2x (GPIO 10)',
    target: 'Bertambah 0.70 mm per jungkitan',
  },
  {
    id: 'chk-vib',
    group: 'Sensor Geoteknik',
    label: 'Cek kekencangan dudukan sensor getar 801S (GPIO 7) & setel trimpot bila sering muncul kode A8',
    target: 'Standby 0.00g (0 pulsa)',
  },
  {
    id: 'chk-rtc-sd',
    group: 'RTC, Storage & Aktuator',
    label: 'Cek tanggal/jam RTC DS3231 (GPIO 15/16) & pastikan MicroSD terdeteksi serta lakukan backup CSV',
    target: 'Jam sesuai WIB & /ews_telemetry.csv aktif',
  },
  {
    id: 'chk-relay',
    group: 'RTC, Storage & Aktuator',
    label: 'Lakukan uji sirine singkat saat aki >= 11.8V untuk memastikan relay GPIO 46 & strobo berfungsi',
    target: 'Sirine & strobo menyala lalu kembali OFF',
  },
];

const CHECKLIST_STORAGE_KEY = 'ews_troubleshoot_checklist_v1';

export const TroubleshootView: React.FC<TroubleshootViewProps> = ({
  ewsNodes,
  currentUser,
  onRequireLogin,
}) => {
  const [selectedEwsId, setSelectedEwsId] = useState<string>(ewsNodes[0]?.id || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<GuideCategory>('all');
  const [isRequestingData, setIsRequestingData] = useState(false);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, Record<string, boolean>>>({});

  // Sinkronkan node terpilih jika daftar EWS baru dimuat
  useEffect(() => {
    if (!selectedEwsId && ewsNodes.length > 0) {
      setSelectedEwsId(ewsNodes[0].id);
    } else if (selectedEwsId && ewsNodes.length > 0 && !ewsNodes.some((n) => n.id === selectedEwsId)) {
      setSelectedEwsId(ewsNodes[0].id);
    }
  }, [ewsNodes, selectedEwsId]);

  // Muat progres checklist dari localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setCheckedMap(parsed);
        }
      }
    } catch {
      // Abaikan jika localStorage korup
    }
  }, []);

  const activeEws = useMemo(
    () => ewsNodes.find((n) => n.id === selectedEwsId) || ewsNodes[0] || null,
    [ewsNodes, selectedEwsId]
  );

  const activeChecklistKey = activeEws?.id || 'GLOBAL';
  const currentChecklist = checkedMap[activeChecklistKey] || {};
  const completedCount = MAINTENANCE_CHECKLIST.filter((c) => Boolean(currentChecklist[c.id])).length;

  const toggleChecklistItem = (itemId: string) => {
    setCheckedMap((prev) => {
      const nodeChecks = prev[activeChecklistKey] || {};
      const next: Record<string, Record<string, boolean>> = {
        ...prev,
        [activeChecklistKey]: {
          ...nodeChecks,
          [itemId]: !nodeChecks[itemId],
        },
      };
      try {
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Abaikan error kuota storage
      }
      return next;
    });
  };

  const resetChecklist = () => {
    setCheckedMap((prev) => {
      const next = { ...prev };
      delete next[activeChecklistKey];
      try {
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Abaikan
      }
      return next;
    });
  };

  const handleRequestLiveCheck = async () => {
    if (!activeEws) return;
    if (!currentUser) {
      onRequireLogin?.('Silakan login sebagai petugas untuk mengirim perintah cek telemetri ke ESP32.');
      return;
    }
    setIsRequestingData(true);
    setRequestNotice(null);
    try {
      await api.controlEws(activeEws.id, { command: 'REQUEST_DATA' });
      setRequestNotice(`Perintah REQUEST_DATA dikirim ke ${activeEws.id}. Menunggu pembaruan sensor...`);
    } catch (err: any) {
      setRequestNotice(`Gagal meminta data dari ${activeEws.id}: ${err?.message || 'Terjadi kesalahan'}`);
    } finally {
      setTimeout(() => setIsRequestingData(false), 1500);
    }
  };

  // Evaluasi diagnostik otomatis berdasarkan nilai live node terpilih dan logika esp_32.ino
  const liveDiagnostics = useMemo(() => {
    if (!activeEws) return [];
    const s = activeEws.sensorData;
    const t = activeEws.thresholds;
    const lowBattLimit = t?.batteryLowVoltage ?? 11.8;
    const batt = Number(s?.batteryVoltage ?? 0);
    const soil = Number(s?.soilMoisture ?? 0);
    const pitch = Number(s?.pitchAngle ?? 0);
    const roll = Number(s?.rollAngle ?? 0);
    const rain = Number(s?.rainfallRate ?? 0);
    const vib = Number(s?.vibrationLevel ?? 0);
    const rssi = Number(s?.wifiRssi ?? s?.gsmSignalDbm ?? -99);
    const sdUsed = Number(s?.microSdStorageUsedMb ?? 0);

    // 1. Diagnostik Daya / Baterai (esp_32.ino baris 1033 & 2401-2412)
    let battStatus: 'ok' | 'warn' | 'err' = 'ok';
    let battMsg = `Tegangan aki normal (${batt.toFixed(2)}V >= ${lowBattLimit.toFixed(2)}V).`;
    if (batt <= 0.5) {
      battStatus = 'err';
      battMsg = 'Kode A1: Terbaca <= 0.5V! Cek sekring aki, header J3 INA (GPIO 13/14), atau pembagi 11:4.';
    } else if (batt <= 1.2) {
      battStatus = 'err';
      battMsg = 'Indikasi error GPIO 14 / divider (~0.9V)! Cek pull-down I2C atau resistor R1 pembagi 11:4.';
    } else if (batt < lowBattLimit) {
      battStatus = 'warn';
      battMsg = `Kode A1: Aki lemah (< ${lowBattLimit.toFixed(2)}V). Relay sirine otomatis dikunci OFF.`;
    }

    // 2. Diagnostik MPU-6050
    let mpuStatus: 'ok' | 'warn' | 'err' = 'ok';
    let mpuMsg = `Pitch ${pitch.toFixed(2)}°, Roll ${roll.toFixed(2)}° (Acuan: ${t?.safeTiltPitch ?? 0}° / ${t?.safeTiltRoll ?? 0}°).`;
    if (Math.abs(pitch) === 0 && Math.abs(roll) === 0) {
      mpuStatus = 'warn';
      mpuMsg = 'Tepat 0.00°/0.00°. Jika tidak berubah saat digoyang, cek I2C MPU-6050 di GPIO 11/12 (0x68).';
    }

    // 3. Diagnostik Kelembapan Tanah (esp_32.ino baris 1595)
    let soilStatus: 'ok' | 'warn' | 'err' = 'ok';
    let soilMsg = `Kelembapan ${soil.toFixed(1)}% (Dry=${t?.soilAdcDry ?? 3300}, Wet=${t?.soilAdcWet ?? 1200}).`;
    if (soil >= 41.5 && soil <= 43.5) {
      soilStatus = 'warn';
      soilMsg = `Nilai ${soil.toFixed(1)}% mendekati fallback 42.5% (bisa berarti kabel probe GPIO 17 putus/short jika angka tidak berubah).`;
    } else if (soil >= (t?.soilMoistureWarning ?? 75)) {
      soilStatus = 'warn';
      soilMsg = `Kode A7: Tanah jenuh (>= ${t?.soilMoistureWarning ?? 75}%).`;
    }

    // 4. Diagnostik Hujan & Getaran
    let rainVibStatus: 'ok' | 'warn' | 'err' = 'ok';
    let rainVibMsg = `Hujan ${rain.toFixed(1)} mm/jam (Kumulatif ${(s?.rainfallCumulative ?? 0).toFixed(2)} mm) • Getaran ${vib.toFixed(3)}g.`;
    if (rain >= (t?.rainDanger ?? 50)) {
      rainVibStatus = 'err';
      rainVibMsg = `Kode A4: Curah hujan ekstrem (${rain.toFixed(1)} mm/jam). Cek corong & reed switch GPIO 10.`;
    } else if (vib >= (t?.vibrationDanger ?? 0.25)) {
      rainVibStatus = 'warn';
      rainVibMsg = `Kode A6/A8: Getaran ${vib.toFixed(3)}g >= batas ${t?.vibrationDanger ?? 0.25}g (GPIO 7).`;
    }

    // 5. Diagnostik Jaringan & Storage
    let netStatus: 'ok' | 'warn' | 'err' = 'ok';
    let netMsg = `WiFi RSSI ${rssi} dBm • IP ${s?.ipAddress || 'Tidak diketahui'} • SD terpakai ${sdUsed} MB.`;
    if (activeEws.status === 'offline') {
      netStatus = 'err';
      netMsg = 'Perangkat OFFLINE (> 6 menit tanpa transmisi). Cek WiFi atau sambungkan ke SoftAP darurat (pass: ewsconfig2026).';
    } else if (rssi <= -82) {
      netStatus = 'warn';
      netMsg = `Sinyal lemah (${rssi} dBm). Pertimbangkan relokasi antena/repeater WiFi.`;
    }

    return [
      {
        key: 'power',
        label: 'Daya & Baterai Aki 12V',
        icon: Battery,
        value: `${batt.toFixed(2)} V`,
        sub: `Solar ${s?.solarCurrent ?? 0} mA • Beban ${s?.batteryCurrent ?? 0} mA`,
        status: battStatus,
        message: battMsg,
      },
      {
        key: 'mpu',
        label: 'Inclinometer MPU-6050',
        icon: Compass,
        value: `P ${pitch.toFixed(1)}° / R ${roll.toFixed(1)}°`,
        sub: `GPIO 11 (SDA), GPIO 12 (SCL)`,
        status: mpuStatus,
        message: mpuMsg,
      },
      {
        key: 'soil',
        label: 'Sensor Kelembapan Tanah',
        icon: Droplets,
        value: `${soil.toFixed(1)} %`,
        sub: `GPIO 17 (ADC2_CH6)`,
        status: soilStatus,
        message: soilMsg,
      },
      {
        key: 'rainvib',
        label: 'Hujan (GPIO 10) & Getar (GPIO 7)',
        icon: CloudRain,
        value: `${rain.toFixed(1)} mm/j • ${vib.toFixed(2)} g`,
        sub: `Kalibrasi ${t?.rainCalibPerTip ?? 0.7} mm/tip`,
        status: rainVibStatus,
        message: rainVibMsg,
      },
      {
        key: 'net',
        label: 'Konektivitas & Storage',
        icon: Wifi,
        value: activeEws.status === 'offline' ? 'OFFLINE' : `${rssi} dBm`,
        sub: `FW ${s?.firmwareVersion || '-'}`,
        status: netStatus,
        message: netMsg,
      },
    ];
  }, [activeEws]);

  const filteredGuides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TROUBLESHOOT_GUIDES.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      const haystack = [
        item.title,
        item.symptom,
        item.pinsOrAddr,
        ...item.causes,
        ...item.steps,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [searchQuery, selectedCategory]);

  const filteredAnomalies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ANOMALY_CODES;
    return ANOMALY_CODES.filter((a) =>
      [a.code, a.title, a.trigger, a.relayBehavior, a.action].join(' ').toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const directIp =
    activeEws?.sensorData?.ipAddress && activeEws.sensorData.ipAddress !== '0.0.0.0'
      ? activeEws.sensorData.ipAddress
      : null;

  return (
    <div className="space-y-6">
      {/* Header Banner & Pemilih Titik EWS */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Pusat Troubleshoot, Diagnostik &amp; Perawatan ESP32-S3 EWS
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pemeriksaan kesehatan sensor langsung, tegangan aki 12V, kode anomali A1–A8, pinout PCB, dan checklist lapangan berbasis firmware{' '}
                <code className="font-mono text-blue-600 dark:text-blue-400">esp_32.ino</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ewsNodes.length > 0 && (
              <select
                value={activeEws?.id || ''}
                onChange={(e) => setSelectedEwsId(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0b0f19] border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Pilih titik EWS untuk diagnostik"
              >
                {ewsNodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.id} &mdash; {node.name} ({node.status.toUpperCase()})
                  </option>
                ))}
              </select>
            )}

            {activeEws && (
              <button
                type="button"
                onClick={handleRequestLiveCheck}
                disabled={isRequestingData}
                className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRequestingData ? 'animate-spin' : ''}`} />
                <span>Cek Ulang Telemetri</span>
              </button>
            )}

            {directIp && (
              <a
                href={`http://${directIp}/`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
                title="Buka Web Server Kalibrasi Lokal ESP32 (Port 80)"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Panel Lokal ({directIp})</span>
              </a>
            )}
          </div>
        </div>

        {requestNotice && (
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>{requestNotice}</span>
          </div>
        )}

        {/* Hasil Diagnostik Langsung Node Terpilih */}
        {activeEws ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 pt-1">
            {liveDiagnostics.map((diag) => {
              const IconComp = diag.icon;
              const styleMap = {
                ok: 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20',
                warn: 'border-amber-300 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20',
                err: 'border-red-300 dark:border-red-800/60 bg-red-50/50 dark:bg-red-950/20',
              }[diag.status];
              const badgeMap = {
                ok: 'text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60',
                warn: 'text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/60',
                err: 'text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/60',
              }[diag.status];
              const badgeText = {
                ok: 'NORMAL',
                warn: 'PERLU CEK',
                err: 'ANOMALI',
              }[diag.status];

              return (
                <div
                  key={diag.key}
                  className={`p-3.5 rounded-xl border ${styleMap} flex flex-col justify-between gap-2`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <IconComp className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                        <span className="truncate">{diag.label}</span>
                      </span>
                      <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded font-mono ${badgeMap}`}>
                        {badgeText}
                      </span>
                    </div>
                    <div className="text-sm font-mono font-bold text-slate-900 dark:text-white">
                      {diag.value}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {diag.sub}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                    {diag.message}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            Belum ada titik EWS yang dimuat untuk diagnostik langsung. Anda tetap dapat menggunakan panduan troubleshoot, tabel kode anomali, pinout PCB, dan checklist perawatan di bawah.
          </div>
        )}
      </div>

      {/* Filter Pencarian Gejala & Kategori */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {(
            [
              { id: 'all', label: 'Semua Topik' },
              { id: 'power', label: 'Daya & Aki' },
              { id: 'sensors', label: 'Sensor Lapangan' },
              { id: 'storage_rtc', label: 'MicroSD & RTC' },
              { id: 'network_relay', label: 'WiFi & Relay' },
            ] as { id: GuideCategory; label: string }[]
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari gejala, kode (A1-A8), GPIO..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0b0f19] border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Panduan Troubleshoot Per Masalah */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            <span>Panduan Penanganan Masalah ({filteredGuides.length})</span>
          </h3>
        </div>

        {filteredGuides.length === 0 ? (
          <div className="p-6 text-center bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500 dark:text-slate-400">
            Tidak ada panduan yang cocok dengan kata kunci &quot;{searchQuery}&quot;.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredGuides.map((guide) => {
              const badgeStyle =
                guide.severity === 'critical'
                  ? 'bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900'
                  : guide.severity === 'warning'
                  ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900'
                  : 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900';

              return (
                <div
                  key={guide.id}
                  className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {guide.title}
                      </h4>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase shrink-0 ${badgeStyle}`}>
                        {guide.severity === 'critical' ? 'Kritis' : guide.severity === 'warning' ? 'Peringatan' : 'Info'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <strong className="text-slate-800 dark:text-slate-100">Gejala:</strong> {guide.symptom}
                    </p>

                    <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-[11px] font-mono text-blue-700 dark:text-blue-300">
                      Pin / Alamat: {guide.pinsOrAddr}
                    </div>

                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Kemungkinan Penyebab
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {guide.causes.map((c, idx) => (
                          <li key={idx}>{c}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">
                        Langkah Perbaikan
                      </div>
                      <ol className="list-decimal pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-200">
                        {guide.steps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Referensi Kode Anomali A1 - A8 & Checklist Perawatan Lapangan */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Tabel Kode Anomali */}
        <div className="xl:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Referensi Kode Anomali Firmware (OK, A1&ndash;A8)</span>
            </h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Kode</th>
                  <th className="py-2 pr-3">Status &amp; Pemicu</th>
                  <th className="py-2 pr-3">Perilaku Relay</th>
                  <th className="py-2">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredAnomalies.map((item) => {
                  const chipColor =
                    item.status === 'bahaya'
                      ? 'bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900'
                      : item.status === 'siaga'
                      ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900'
                      : item.status === 'baterai_lemah'
                      ? 'bg-orange-100 dark:bg-orange-950/80 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-900'
                      : 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900';

                  return (
                    <tr key={item.code} className="align-top">
                      <td className="py-2.5 pr-3">
                        <span className={`inline-block px-2 py-0.5 rounded font-mono font-bold border ${chipColor}`}>
                          {item.code}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-slate-800 dark:text-slate-100">{item.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.trigger}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        {item.relayBehavior}
                      </td>
                      <td className="py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.action}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Checklist Perawatan Lapangan Interaktif */}
        <div className="xl:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Checklist Perawatan ({activeChecklistKey})</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Progres tersimpan lokal di browser: {completedCount}/{MAINTENANCE_CHECKLIST.length} item
              </p>
            </div>
            <button
              type="button"
              onClick={resetChecklist}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${(completedCount / MAINTENANCE_CHECKLIST.length) * 100}%` }}
            />
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {MAINTENANCE_CHECKLIST.map((item) => {
              const checked = Boolean(currentChecklist[item.id]);
              return (
                <label
                  key={item.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
                      : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-800'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleChecklistItem(item.id)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                      {item.group}
                    </span>
                    <span
                      className={`font-medium block mt-0.5 ${
                        checked
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {item.label}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block mt-0.5">
                      Target: {item.target}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tabel Pinout Schematic ESP32-S3 */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CircuitBoard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Peta Pinout PCB ESP32-S3 (Schematic_EWS45_2026-09-28.pdf)</span>
          </h3>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            <span>ESP32S3N16R8 &bull; FreeRTOS Dual-Core</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Pin ESP32-S3</th>
                <th className="py-2 pr-3">Net Schematic</th>
                <th className="py-2 pr-3">Komponen / Modul</th>
                <th className="py-2 pr-3">Bus / Protokol</th>
                <th className="py-2">Catatan Diagnostik Firmware</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {PIN_MAPPINGS.map((pin) => (
                <tr key={pin.gpio} className="align-top">
                  <td className="py-2 pr-3 font-mono font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                    {pin.gpio}
                  </td>
                  <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {pin.schematicNet}
                  </td>
                  <td className="py-2 pr-3 font-semibold text-slate-800 dark:text-slate-100">
                    {pin.component}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {pin.busProtocol}
                  </td>
                  <td className="py-2 text-[11px] text-slate-600 dark:text-slate-300">
                    {pin.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Ringkasan Mekanisme Proteksi & Jadwal */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-[11px]">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 flex items-start gap-2">
            <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-800 dark:text-slate-100 block">Proteksi Relay &amp; Siklus Sirine</strong>
              <span className="text-slate-500 dark:text-slate-400">
                Default bunyi 60 detik / jeda 30 detik. Otomatis terkunci OFF bila aki &lt; 11.8V atau status masih Siaga.
              </span>
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 flex items-start gap-2">
            <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-800 dark:text-slate-100 block">Penyimpanan Hybrid &amp; Auto-Prune</strong>
              <span className="text-slate-500 dark:text-slate-400">
                MicroSD dipangkas 50% baris terlama jika &gt; 5MB atau sisa &lt; 10MB; SPIFFS internal dipangkas jika &gt; 70%.
              </span>
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 flex items-start gap-2">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-800 dark:text-slate-100 block">Reset Harian &amp; Reboot 00:00 WIB</strong>
              <span className="text-slate-500 dark:text-slate-400">
                Akumulasi curah hujan harian disimpan di NVS (ews_rain) dan direset pada pergantian hari 00:00 WIB.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
