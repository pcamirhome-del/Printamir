import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { PrinterProfile, PrintLogEntry } from '../types/print';

interface PrintAmirDB extends DBSchema {
  print_history: {
    key: string;
    value: PrintLogEntry;
    indexes: { 'by-timestamp': number };
  };
  custom_printers: {
    key: string;
    value: PrinterProfile;
  };
}

const DB_NAME = 'print_amir_offline_db';
const DB_VERSION = 1;

export const BUILT_IN_PRINTERS: PrinterProfile[] = [
  {
    id: 'kyocera-taskalfa-5052ci',
    name: 'Kyocera TASKalfa 5052ci',
    brand: 'Kyocera',
    model: 'TASKalfa 5052ci',
    ipAddress: '192.168.1.201',
    hostname: 'KM292BD5',
    port: 9100,
    isColor: true,
    maxPaperSize: 'A3',
    supportedSizes: ['A3', 'A4', 'A5', 'B5', 'Letter', 'Legal'],
    supportsDuplex: true,
    isBuiltIn: true,
    specsAr:
      'طابعة ليزر ألوان متعددة المهام (Color Laser MFP)، تدعم A3 / A4 / A5 / B5 / Letter / Legal، طباعة تلقائية على الوجهين (Auto-Duplex)، طابعة شبكة فائقة السرعة.',
    specsEn:
      'Color Laser MFP, Supports A3 / A4 / A5 / B5 / Letter / Legal, Auto-Duplex, High-Speed Network Printer.',
  },
  {
    id: 'kyocera-taskalfa-5002i',
    name: 'Kyocera TASKalfa 5002i',
    brand: 'Kyocera',
    model: 'TASKalfa 5002i',
    ipAddress: '192.168.1.200',
    hostname: 'KM898FF0',
    port: 9100,
    isColor: false,
    maxPaperSize: 'A3',
    supportedSizes: ['A3', 'A4', 'A5', 'B5', 'Letter', 'Legal'],
    supportsDuplex: true,
    isBuiltIn: true,
    specsAr:
      'طابعة ليزر أبيض وأسود متعددة المهام (Monochrome B&W Laser MFP)، تدعم A3 / A4 / A5 / B5 / Letter / Legal، طباعة تلقائية على الوجهين (Auto-Duplex).',
    specsEn:
      'Monochrome (B&W) Laser MFP, Supports A3 / A4 / A5 / B5 / Letter / Legal, Auto-Duplex.',
  },
];

export const BRAND_PRESETS: Record<
  PrinterProfile['brand'],
  {
    labelAr: string;
    labelEn: string;
    defaultModel: string;
    defaultPort: number;
    defaultColor: boolean;
    defaultDuplex: boolean;
    defaultMaxPaper: PrinterProfile['maxPaperSize'];
    specsAr: string;
    specsEn: string;
  }
> = {
  Kyocera: {
    labelAr: 'Kyocera (TASKalfa / ECOSYS)',
    labelEn: 'Kyocera (TASKalfa / ECOSYS)',
    defaultModel: 'TASKalfa / ECOSYS Series',
    defaultPort: 9100,
    defaultColor: true,
    defaultDuplex: true,
    defaultMaxPaper: 'A3',
    specsAr: 'متوافقة مع Command Center RX و Kyocera Mobile Print و Raw TCP 9100.',
    specsEn: 'Compatible with Command Center RX, Kyocera Mobile Print & Raw TCP 9100.',
  },
  HP: {
    labelAr: 'HP (LaserJet / OfficeJet / Smart Tank)',
    labelEn: 'HP (LaserJet / OfficeJet / Smart Tank)',
    defaultModel: 'LaserJet Pro / Enterprise',
    defaultPort: 9100,
    defaultColor: true,
    defaultDuplex: true,
    defaultMaxPaper: 'A4',
    specsAr: 'متوافقة مع HP JetDirect (9100) و HP Embedded Web Server و HP Smart.',
    specsEn: 'Compatible with HP JetDirect (9100), HP EWS, AirPrint & HP Smart.',
  },
  Dell: {
    labelAr: 'Dell (Laser / Color MFP)',
    labelEn: 'Dell (Laser / Color MFP)',
    defaultModel: 'Dell Color Laser MFP',
    defaultPort: 9100,
    defaultColor: true,
    defaultDuplex: true,
    defaultMaxPaper: 'A4',
    specsAr: 'متوافقة مع Dell Printer Web Tool و PCL6/PostScript و Mopria.',
    specsEn: 'Compatible with Dell Printer Web Tool, PCL6/PostScript & Mopria.',
  },
  Generic: {
    labelAr: 'طابعة عامة (AirPrint / Mopria / Wi-Fi / USB)',
    labelEn: 'Generic (AirPrint / Mopria / Wi-Fi / USB)',
    defaultModel: 'Universal IPP / USB Spooler',
    defaultPort: 631,
    defaultColor: true,
    defaultDuplex: true,
    defaultMaxPaper: 'A3',
    specsAr: 'متوافقة مع جميع طابعات الويندوز والماك والأندرويد والآيفون عبر المتصفح.',
    specsEn: 'Universal compatibility with Windows, macOS, Android Mopria, and iOS AirPrint.',
  },
};

let dbPromise: Promise<IDBPDatabase<PrintAmirDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<PrintAmirDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('print_history')) {
          const historyStore = db.createObjectStore('print_history', { keyPath: 'id' });
          historyStore.createIndex('by-timestamp', 'timestamp');
        }
        if (!db.objectStoreNames.contains('custom_printers')) {
          db.createObjectStore('custom_printers', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllPrinters(): Promise<PrinterProfile[]> {
  try {
    const db = await getDb();
    const custom = await db.getAll('custom_printers');
    return [...BUILT_IN_PRINTERS, ...custom];
  } catch {
    return [...BUILT_IN_PRINTERS];
  }
}

export async function saveCustomPrinter(printer: PrinterProfile): Promise<void> {
  const db = await getDb();
  await db.put('custom_printers', printer);
}

export async function deleteCustomPrinter(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('custom_printers', id);
}

export async function addPrintLog(entry: PrintLogEntry): Promise<void> {
  const db = await getDb();
  await db.put('print_history', entry);
}

export async function getAllPrintLogs(): Promise<PrintLogEntry[]> {
  try {
    const db = await getDb();
    const all = await db.getAll('print_history');
    return all.sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

export async function deletePrintLog(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('print_history', id);
}

export async function clearAllPrintLogs(): Promise<void> {
  const db = await getDb();
  await db.clear('print_history');
}
