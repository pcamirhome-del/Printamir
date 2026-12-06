import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  PrinterProfile,
  PrintLogEntry,
  SupportedFileType,
  UploadedFileItem,
} from '../types/print';

export interface PersistedWorkspaceFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  fileType: SupportedFileType;
  excelSheets?: string[];
  selectedExcelSheet?: string;
  buffer: ArrayBuffer;
}

export interface ActiveWorkspaceRecord {
  id: 'current_session';
  files: PersistedWorkspaceFile[];
  clearedByUser: boolean;
  updatedAt: number;
}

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
  active_workspace: {
    key: string;
    value: ActiveWorkspaceRecord;
  };
}

const DB_NAME = 'print_amir_offline_db';
const DB_VERSION = 2;
const SYNC_CHANNEL_NAME = 'print_amir_realtime_sync_v1';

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
let persistenceRequested = false;

/**
 * Enables persistent local storage in the browser so IndexedDB cache is never evicted.
 */
export async function enablePersistentLocalCache(): Promise<void> {
  if (persistenceRequested) return;
  persistenceRequested = true;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      await navigator.storage.persist();
    }
  } catch {
    // Ignore if browser permissions disallow silent persist
  }
}

function getDb() {
  enablePersistentLocalCache();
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
        if (!db.objectStoreNames.contains('active_workspace')) {
          db.createObjectStore('active_workspace', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

// Real-Time In-Memory + Multi-Tab BroadcastChannel Reactive Subscription Engine (onSnapshot equivalent)
type PrintersListener = (printers: PrinterProfile[]) => void;
type LogsListener = (logs: PrintLogEntry[]) => void;

const printersListeners = new Set<PrintersListener>();
const logsListeners = new Set<LogsListener>();

const broadcastChannel: BroadcastChannel | null = (() => {
  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      return new BroadcastChannel(SYNC_CHANNEL_NAME);
    }
  } catch {
    // Restricted mobile WebView or private mode
  }
  return null;
})();

async function emitPrintersUpdate(broadcast = true): Promise<void> {
  const list = await getAllPrinters();
  printersListeners.forEach((listener) => listener(list));
  if (broadcast && broadcastChannel) {
    try {
      broadcastChannel.postMessage({ type: 'PRINTERS_UPDATED', payload: list });
    } catch {
      // ignore
    }
  }
}

async function emitLogsUpdate(broadcast = true): Promise<void> {
  const list = await getAllPrintLogs();
  logsListeners.forEach((listener) => listener(list));
  if (broadcast && broadcastChannel) {
    try {
      broadcastChannel.postMessage({ type: 'LOGS_UPDATED', payload: list });
    } catch {
      // ignore
    }
  }
}

if (broadcastChannel) {
  broadcastChannel.onmessage = (event) => {
    const data = event.data;
    if (!data) return;
    if (data.type === 'PRINTERS_UPDATED') {
      if (Array.isArray(data.payload)) {
        printersListeners.forEach((listener) => listener(data.payload));
      } else {
        emitPrintersUpdate(false);
      }
    } else if (data.type === 'LOGS_UPDATED') {
      if (Array.isArray(data.payload)) {
        logsListeners.forEach((listener) => listener(data.payload));
      } else {
        emitLogsUpdate(false);
      }
    }
  };
}

/**
 * Real-time listener (`onSnapshot` pattern) for printers store with automatic initial emission
 * and clean `unsubscribe` function to prevent memory leaks on component unmount.
 */
export function onPrintersSnapshot(callback: PrintersListener): () => void {
  printersListeners.add(callback);
  getAllPrinters().then((list) => {
    if (printersListeners.has(callback)) {
      callback(list);
    }
  });
  return () => {
    printersListeners.delete(callback);
  };
}

/**
 * Real-time listener (`onSnapshot` pattern) for print_history store with automatic initial emission
 * and clean `unsubscribe` function to prevent memory leaks on component unmount.
 */
export function onPrintLogsSnapshot(callback: LogsListener): () => void {
  logsListeners.add(callback);
  getAllPrintLogs().then((list) => {
    if (logsListeners.has(callback)) {
      callback(list);
    }
  });
  return () => {
    logsListeners.delete(callback);
  };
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
  await emitPrintersUpdate(true);
}

export async function deleteCustomPrinter(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('custom_printers', id);
  await emitPrintersUpdate(true);
}

export async function addPrintLog(entry: PrintLogEntry): Promise<void> {
  const db = await getDb();
  await db.put('print_history', entry);
  await emitLogsUpdate(true);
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
  await emitLogsUpdate(true);
}

export async function clearAllPrintLogs(): Promise<void> {
  const db = await getDb();
  await db.clear('print_history');
  await emitLogsUpdate(true);
}

/**
 * Persists the currently uploaded workspace files (excluding sample-4p) in IndexedDB
 * as ArrayBuffers so closing & reopening the browser/PWA preserves active files on the main screen.
 */
export async function saveActiveWorkspace(
  items: UploadedFileItem[],
  clearedByUser = false
): Promise<void> {
  try {
    const db = await getDb();
    const realItems = items.filter((item) => item.id !== 'sample-4p');
    const serialized: PersistedWorkspaceFile[] = await Promise.all(
      realItems.map(async (item) => ({
        id: item.id,
        name: item.name,
        size: item.size,
        mimeType: item.file.type || 'application/octet-stream',
        fileType: item.fileType,
        excelSheets: item.excelSheets,
        selectedExcelSheet: item.selectedExcelSheet,
        buffer: await item.file.arrayBuffer(),
      }))
    );

    await db.put('active_workspace', {
      id: 'current_session',
      files: serialized,
      clearedByUser: serialized.length === 0 && clearedByUser,
      updatedAt: Date.now(),
    });
  } catch {
    // Ignore storage quota / private mode failures gracefully
  }
}

export async function loadActiveWorkspace(): Promise<{
  files: UploadedFileItem[];
  clearedByUser: boolean;
} | null> {
  try {
    const db = await getDb();
    const record = await db.get('active_workspace', 'current_session');
    if (!record) return null;

    const files: UploadedFileItem[] = (record.files || []).map((pf) => ({
      id: pf.id,
      file: new File([pf.buffer], pf.name, {
        type: pf.mimeType || 'application/octet-stream',
      }),
      name: pf.name,
      size: pf.size,
      fileType: pf.fileType,
      excelSheets: pf.excelSheets,
      selectedExcelSheet: pf.selectedExcelSheet,
    }));

    return {
      files,
      clearedByUser: Boolean(record.clearedByUser),
    };
  } catch {
    return null;
  }
}
