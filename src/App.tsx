/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignJustify,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Grid,
  History,
  Image as ImageIcon,
  Layers,
  Maximize,
  Menu,
  Minus,
  Moon,
  Palette,
  Plus,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  Repeat,
  Send,
  Share2,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { PrintersManagerView } from './components/PrintersManagerView';
import { PrintLogsView } from './components/PrintLogsView';
import { SheetPreviewCanvas } from './components/SheetPreviewCanvas';
import {
  DuplexDiagram,
  LayoutModeIcon,
  RepeatDiagram,
} from './components/VisualDiagrams';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { translations } from './i18n/translations';
import {
  addPrintLog,
  BUILT_IN_PRINTERS,
  clearAllPrintLogs,
  deleteCustomPrinter,
  deletePrintLog,
  enablePersistentLocalCache,
  loadActiveWorkspace,
  onPrintersSnapshot,
  onPrintLogsSnapshot,
  saveActiveWorkspace,
  saveCustomPrinter,
} from './services/db';
import {
  buildUnifiedSourcePdf,
  createSample4PagePdfFile,
  detectFileType,
  inspectExcelSheets,
} from './services/documentParser';
import {
  generateImposedPdf,
  renderFirstSheetThumbnail,
} from './services/impositionEngine';
import {
  downloadLocalPrintBridgeScript,
  downloadPdfBytes,
  preparePrintSheets,
  printPdfViaNativeSpooler,
  sendToLocalLanBridge,
  sharePdfViaMobileService,
} from './services/printExecution';
import {
  DuplexMode,
  ImposedOutputResult,
  Language,
  NUpPages,
  PAPER_DIMENSIONS,
  PaperOrientation,
  PaperSizeKey,
  PrinterProfile,
  PrintLogEntry,
  PrintSettings,
  RepeatCount,
  ThemeMode,
  UploadedFileItem,
} from './types/print';

type ActiveTab = 'studio' | 'printers' | 'logs';
type ActiveModal =
  | null
  | 'size'
  | 'sides'
  | 'layout'
  | 'quality'
  | 'copies'
  | 'printer'
  | 'settingsHub';

const DEFAULT_SETTINGS: PrintSettings = {
  paperSize: 'A4',
  orientation: 'auto',
  autoFitMargins: true, // Default ON: Auto-fit safe printable margins
  duplexMode: 'simplex',
  layoutMode: 'repeat',
  repeatCount: 1,
  repeatCutMarks: true,
  nUpPages: 4,
  nUpBorders: true,
  readingDirection: 'rtl',
  bookletDirection: 'rtl',
  posterTargetPage: 1,
  posterOverlapMm: 5,
  posterCutMarks: true,
  imageScaleMode: 'fit',
  excelFitColumns: true, // Default ON: Fit all Excel columns to 1 page width
  excelSheetName: '',
  copies: 1,
  collate: true,
  pageRangeMode: 'all',
  customPageRange: '1-4',
  colorMode: 'color',
  quality: 'high',
};

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('print_amir_theme');
      return saved === 'light' || saved === 'dark' ? saved : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [now, setNow] = useState<Date>(() => new Date());

  // Files & PDF Engine State
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
  const [settings, setSettings] = useState<PrintSettings>(DEFAULT_SETTINGS);
  const [sourcePdfBytes, setSourcePdfBytes] = useState<Uint8Array | null>(null);
  const [imposedResult, setImposedResult] = useState<ImposedOutputResult | null>(
    null
  );
  const [currentSheet, setCurrentSheet] = useState<number>(1);
  const [isBuildingSource, setIsBuildingSource] = useState<boolean>(false);
  const [isImposing, setIsImposing] = useState<boolean>(false);
  const [workspaceHydrated, setWorkspaceHydrated] = useState<boolean>(false);
  const skipNextWorkspaceSaveRef = useRef<boolean>(false);
  const userClearedRef = useRef<boolean>(false);
  const isProcessing = isBuildingSource || isImposing;
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Real Print Completion Confirmation Modal
  const [printSuccessInfo, setPrintSuccessInfo] = useState<{
    printerName: string;
    paperSize: string;
    sheets: number;
  } | null>(null);

  // Printers & History State
  const [printers, setPrinters] = useState<PrinterProfile[]>(BUILT_IN_PRINTERS);
  const [activePrinter, setActivePrinter] = useState<PrinterProfile>(
    BUILT_IN_PRINTERS[0]
  );
  const [logs, setLogs] = useState<PrintLogEntry[]>([]);
  const [showIOSGuide, setShowIOSGuide] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const t = translations[lang];

  // Apply theme class & persist in localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('print_amir_theme', theme);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0b1120' : '#f8fafc');
    }
  }, [theme]);

  // Sync HTML dir and lang attributes
  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  // Live 12-hour digital clock
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Real-time reactive subscriptions with unsubscribe cleanup
  useEffect(() => {
    enablePersistentLocalCache();

    const unsubscribePrinters = onPrintersSnapshot((list) => {
      setPrinters(list);
      setActivePrinter((prev) => {
        const stillExists = list.find((p) => p.id === prev.id);
        return stillExists || list[0] || BUILT_IN_PRINTERS[0];
      });
    });

    const unsubscribeLogs = onPrintLogsSnapshot((list) => {
      setLogs(list);
    });

    return () => {
      unsubscribePrinters();
      unsubscribeLogs();
    };
  }, []);

  // Restore persisted workspace files on startup; fallback to 4-Page Calibration Sample on first launch
  useEffect(() => {
    let mounted = true;
    async function hydrateWorkspace() {
      const saved = await loadActiveWorkspace();
      if (!mounted) return;

      if (saved && saved.files.length > 0) {
        skipNextWorkspaceSaveRef.current = true;
        userClearedRef.current = false;
        setUploadedFiles(saved.files);
        setWorkspaceHydrated(true);
        return;
      }

      if (saved && saved.clearedByUser) {
        skipNextWorkspaceSaveRef.current = true;
        userClearedRef.current = true;
        setWorkspaceHydrated(true);
        return;
      }

      try {
        const sampleFile = await createSample4PagePdfFile();
        if (!mounted) return;
        skipNextWorkspaceSaveRef.current = true;
        setUploadedFiles([
          {
            id: 'sample-4p',
            file: sampleFile,
            name: sampleFile.name,
            size: sampleFile.size,
            fileType: 'pdf',
          },
        ]);
      } catch {
        // Leave queue empty if device cannot allocate sample canvas on startup
      } finally {
        if (mounted) {
          setWorkspaceHydrated(true);
        }
      }
    }
    hydrateWorkspace();
    return () => {
      mounted = false;
    };
  }, []);

  // Persist active uploaded files to IndexedDB whenever modified so they remain after closing & reopening
  useEffect(() => {
    if (!workspaceHydrated) return;
    if (skipNextWorkspaceSaveRef.current) {
      skipNextWorkspaceSaveRef.current = false;
      return;
    }
    saveActiveWorkspace(uploadedFiles, userClearedRef.current);
  }, [uploadedFiles, workspaceHydrated]);

  const showNotice = useCallback((msg: string) => {
    setStatusToast(msg);
    setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  // Rebuild unified source PDF when uploaded files or source-level formatting change
  useEffect(() => {
    let cancelled = false;
    async function buildSource() {
      if (uploadedFiles.length === 0) {
        setSourcePdfBytes(null);
        setImposedResult(null);
        setIsBuildingSource(false);
        return;
      }
      setIsBuildingSource(true);
      try {
        const bytes = await buildUnifiedSourcePdf(uploadedFiles, settings);
        if (!cancelled) {
          setSourcePdfBytes(bytes);
        }
      } catch (err) {
        if (!cancelled) {
          setSourcePdfBytes(null);
          setImposedResult(null);
          showNotice(err instanceof Error ? err.message : 'Parse error');
        }
      } finally {
        if (!cancelled) setIsBuildingSource(false);
      }
    }
    buildSource();
    return () => {
      cancelled = true;
    };
  }, [
    uploadedFiles,
    settings.paperSize,
    settings.orientation,
    settings.autoFitMargins,
    settings.imageScaleMode,
    settings.excelFitColumns,
    settings.excelSheetName,
    showNotice,
  ]);

  // Re-run mathematical imposition on any layout/print setting change
  const currentRangeTrigger =
    settings.pageRangeMode === 'current' ? currentSheet : 0;

  useEffect(() => {
    let cancelled = false;
    let printPrepTimer: ReturnType<typeof setTimeout> | null = null;
    async function runImposition() {
      if (!sourcePdfBytes) {
        setImposedResult(null);
        setIsImposing(false);
        return;
      }
      setIsImposing(true);
      try {
        const result = await generateImposedPdf(
          sourcePdfBytes,
          settings,
          currentRangeTrigger || 1
        );
        if (!cancelled) {
          setImposedResult(result);
          setCurrentSheet((prev) =>
            Math.max(1, Math.min(result.totalOutputSheets, prev))
          );
          // Prepare print sheets shortly after preview mounts to avoid worker contention
          printPrepTimer = setTimeout(() => {
            if (!cancelled) {
              preparePrintSheets(
                result.finalPdfBytes,
                settings.paperSize,
                result.isLandscape
              ).catch(() => {});
            }
          }, 120);
        }
      } catch (err) {
        if (!cancelled) {
          showNotice(err instanceof Error ? err.message : 'Imposition error');
        }
      } finally {
        if (!cancelled) setIsImposing(false);
      }
    }
    runImposition();
    return () => {
      cancelled = true;
      if (printPrepTimer) clearTimeout(printPrepTimer);
    };
  }, [
    sourcePdfBytes,
    settings.paperSize,
    settings.orientation,
    settings.autoFitMargins,
    settings.duplexMode,
    settings.layoutMode,
    settings.repeatCount,
    settings.repeatCutMarks,
    settings.nUpPages,
    settings.nUpBorders,
    settings.readingDirection,
    settings.bookletDirection,
    settings.posterTargetPage,
    settings.posterOverlapMm,
    settings.posterCutMarks,
    settings.copies,
    settings.collate,
    settings.pageRangeMode,
    settings.customPageRange,
    settings.colorMode,
    settings.quality,
    currentRangeTrigger,
    showNotice,
  ]);

  const handleSelectPrinter = (printer: PrinterProfile) => {
    setActivePrinter(printer);
    if (!printer.isColor && settings.colorMode !== 'grayscale') {
      setSettings((prev) => ({ ...prev, colorMode: 'grayscale' }));
      showNotice(`${printer.name} -> ${t.colorGray}`);
    }
  };

  const handleFilesSelected = async (rawFiles: File[]) => {
    if (rawFiles.length === 0) return;
    userClearedRef.current = false;
    const newItems: UploadedFileItem[] = [];

    for (const rawFile of rawFiles) {
      const fileType = detectFileType(rawFile);
      let excelSheets: string[] | undefined;
      let selectedExcelSheet: string | undefined;

      if (fileType === 'excel') {
        excelSheets = await inspectExcelSheets(rawFile);
        selectedExcelSheet = excelSheets[0];
      }

      newItems.push({
        id: `${rawFile.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file: rawFile,
        name: rawFile.name,
        size: rawFile.size,
        fileType,
        excelSheets,
        selectedExcelSheet,
      });
    }

    setUploadedFiles((prev) => {
      const filtered = prev.filter((item) => item.id !== 'sample-4p');
      return [...filtered, ...newItems];
    });
    setCurrentSheet(1);
  };

  const handleLoadSampleDocument = async () => {
    userClearedRef.current = false;
    const sampleFile = await createSample4PagePdfFile();
    setUploadedFiles([
      {
        id: 'sample-4p',
        file: sampleFile,
        name: sampleFile.name,
        size: sampleFile.size,
        fileType: 'pdf',
      },
    ]);
    setCurrentSheet(1);
  };

  const logCompletedPrintJob = async () => {
    if (!imposedResult || uploadedFiles.length === 0) return;
    const primaryFile = uploadedFiles[0];
    const combinedName =
      uploadedFiles.length === 1
        ? primaryFile.name
        : `${primaryFile.name} (+${uploadedFiles.length - 1})`;
    const totalBytes = uploadedFiles.reduce((acc, f) => acc + f.size, 0);

    const thumbnailDataUrl = await renderFirstSheetThumbnail(
      imposedResult.finalPdfBytes
    );

    const entry: PrintLogEntry = {
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: combinedName,
      fileType: primaryFile.fileType,
      fileSize: totalBytes,
      timestamp: Date.now(),
      printerName: activePrinter.name,
      printerIp: activePrinter.ipAddress,
      paperSize: settings.paperSize,
      orientation: settings.orientation,
      duplexMode: settings.duplexMode,
      layoutMode: imposedResult.impositionSummary,
      colorMode: settings.colorMode,
      quality: settings.quality,
      copies: settings.copies,
      collate: settings.collate,
      totalSheets: imposedResult.totalOutputSheets,
      thumbnailDataUrl,
    };

    setLogs((prev) => [entry, ...prev]);
    await addPrintLog(entry);
  };

  const showPrintSuccess = () => {
    if (!imposedResult) return;
    setPrintSuccessInfo({
      printerName: activePrinter.name,
      paperSize: settings.paperSize,
      sheets: imposedResult.physicalSheetCount,
    });
  };

  const handleNativePrint = async (
    customBytes?: Uint8Array,
    labelSuffix = ''
  ) => {
    if (!imposedResult) return;
    const targetBytes = customBytes || imposedResult.finalPdfBytes;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir.pdf';
    try {
      await printPdfViaNativeSpooler(
        targetBytes,
        settings.paperSize,
        imposedResult.isLandscape,
        `${primaryName}${labelSuffix}`
      );
      await logCompletedPrintJob().catch(() => {});
      showPrintSuccess();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Print failed');
    }
  };

  const handleDirectLanPrint = async () => {
    if (!imposedResult) return;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir.pdf';
    const res = await sendToLocalLanBridge(
      imposedResult.finalPdfBytes,
      activePrinter,
      primaryName
    );
    if (res.ok) {
      await logCompletedPrintJob();
      showPrintSuccess();
    } else {
      showNotice(res.message);
    }
  };

  const handleMobileSharePrint = async () => {
    if (!imposedResult) return;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir.pdf';
    try {
      await sharePdfViaMobileService(
        imposedResult.finalPdfBytes,
        primaryName,
        activePrinter
      );
      await logCompletedPrintJob();
      showPrintSuccess();
    } catch {
      // User cancelled system share sheet
    }
  };

  const handleSaveImposedPdf = async () => {
    if (!imposedResult) return;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir.pdf';
    downloadPdfBytes(imposedResult.finalPdfBytes, primaryName);
    await logCompletedPrintJob();
    showPrintSuccess();
  };

  const formattedClock = now.toLocaleTimeString(
    lang === 'ar' ? 'ar-EG' : 'en-US',
    {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }
  );

  // Ultra-short active summaries for the main Option Tile Buttons
  const orientLabel =
    settings.orientation === 'portrait'
      ? t.orientPortrait
      : settings.orientation === 'landscape'
      ? t.orientLandscape
      : t.orientAuto;

  const sidesLabel =
    settings.duplexMode === 'simplex'
      ? t.simplex
      : settings.duplexMode === 'duplex-long'
      ? t.duplexLong
      : settings.duplexMode === 'duplex-short'
      ? t.duplexShort
      : t.manualDuplex;

  const layoutLabel =
    settings.layoutMode === 'repeat'
      ? `${settings.repeatCount}×`
      : settings.layoutMode === 'nup'
      ? `${settings.nUpPages}-Up`
      : settings.layoutMode === 'booklet'
      ? settings.bookletDirection === 'rtl'
        ? t.bookletRtl
        : t.bookletLtr
      : t.tabPoster;

  const qualityLabel = `${
    settings.colorMode === 'color' ? t.colorFull : t.colorGray
  } · ${
    settings.quality === 'draft'
      ? '100'
      : settings.quality === 'standard'
      ? '180'
      : '300'
  } DPI`;

  const hasImages = uploadedFiles.some((f) => f.fileType === 'image');
  const hasExcel = uploadedFiles.some((f) => f.fileType === 'excel');

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-900 dark:bg-[#0b1120] dark:text-slate-100 transition-colors duration-150">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 py-3 bg-white/90 dark:bg-[#0b1120]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        {/* Left/Right Brand + Drawer Menu Button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-[#1e293b] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            aria-label={t.menuTitle}
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="text-lg font-bold tracking-tight text-emerald-600 dark:text-emerald-400 whitespace-nowrap cursor-pointer"
          >
            {t.appName}
          </button>
        </div>

        {/* Desktop Nav Links */}
        <nav className="hidden lg:flex items-center gap-7 text-sm font-bold text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`py-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'studio'
                ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.navPrint}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('printers')}
            className={`py-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'printers'
                ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.navPrinters} ({printers.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`py-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'logs'
                ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.navLogs} ({logs.length})
          </button>
        </nav>

        {/* Right Controls: Clock + Theme Toggle + Language + Install */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 px-2">
            <Clock className="w-3.5 h-3.5 text-cyan-500" />
            {formattedClock}
          </span>

          {/* Prominent Light/Dark Mode Toggle */}
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1e293b] hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-amber-300 text-xs font-bold transition-colors cursor-pointer"
            title={theme === 'dark' ? t.themeLight : t.themeDark}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
            <span className="hidden sm:inline">
              {theme === 'dark' ? t.themeLight : t.themeDark}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-[#1e293b] hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Globe className="w-4 h-4 text-cyan-500" />
            <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {t.installApp}
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-cyan-300 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {t.installIOS}
            </button>
          )}
        </div>
      </header>

      {/* Offline Status Strip */}
      {!isOnline && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-1.5 flex items-center justify-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
          <WifiOff className="w-3.5 h-3.5" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {/* Toast Feedback */}
      {statusToast && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-[#1e293b] text-white border border-emerald-500/60 text-xs font-bold shadow-2xl">
          <span>{statusToast}</span>
          <button
            type="button"
            onClick={() => setStatusToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.xls,.csv"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          handleFilesSelected(picked);
        }}
        className="hidden"
      />

      {/* Main Content */}
      <main className="flex-1 max-w-[1520px] w-full mx-auto px-4 sm:px-6 py-5 pb-24 lg:pb-8">
        {activeTab === 'printers' ? (
          <PrintersManagerView
            lang={lang}
            printers={printers}
            activePrinter={activePrinter}
            onSelectPrinter={handleSelectPrinter}
            onSaveCustomPrinter={async (newP) => {
              setPrinters((prev) => [
                ...prev.filter((p) => p.id !== newP.id),
                newP,
              ]);
              await saveCustomPrinter(newP);
            }}
            onDeleteCustomPrinter={async (id) => {
              setPrinters((prev) => {
                const next = prev.filter((p) => p.id !== id);
                if (activePrinter.id === id && next.length > 0) {
                  setActivePrinter(next[0]);
                }
                return next;
              });
              await deleteCustomPrinter(id);
            }}
          />
        ) : activeTab === 'logs' ? (
          <PrintLogsView
            lang={lang}
            logs={logs}
            onDeleteLog={async (id) => {
              setLogs((prev) => prev.filter((l) => l.id !== id));
              await deletePrintLog(id);
            }}
            onClearAllLogs={async () => {
              setLogs([]);
              await clearAllPrintLogs();
            }}
          />
        ) : (
          /* Icon-Driven Print Studio */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT / CONTROL PANEL: Clean Large Icon Option Buttons + File Queue */}
            <div className="lg:col-span-4 space-y-4">
              {/* Quick Upload & Sample Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <Upload className="w-5 h-5" />
                  <span>{t.btnUpload}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleDocument}
                  className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-white dark:bg-[#1e293b] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-cyan-300 text-sm font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <FileText className="w-5 h-5 text-cyan-500" />
                  <span>{t.btnSample}</span>
                </button>
              </div>

              {/* Queued Files Strip */}
              {uploadedFiles.length > 0 && (
                <div className="p-3 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                    <span>
                      {uploadedFiles.length}{' '}
                      {lang === 'ar' ? 'ملف' : 'file(s)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        userClearedRef.current = true;
                        setUploadedFiles([]);
                      }}
                      className="text-rose-500 hover:text-rose-400 cursor-pointer"
                    >
                      {t.clearFiles}
                    </button>
                  </div>

                  <div className="max-h-32 overflow-y-auto space-y-1.5">
                    {uploadedFiles.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-[#1e293b]/80 border border-slate-200/80 dark:border-slate-800 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {item.fileType === 'image' ? (
                            <ImageIcon className="w-4 h-4 text-cyan-500 shrink-0" />
                          ) : item.fileType === 'excel' ? (
                            <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
                          )}
                          <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                            {item.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedFiles((prev) => {
                              const next = prev.filter((f) => f.id !== item.id);
                              if (next.length === 0) {
                                userClearedRef.current = true;
                              }
                              return next;
                            })
                          }
                          className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Quick Sheet / Image Scaling Button Pills when applicable */}
                  {hasExcel &&
                    uploadedFiles
                      .filter((f) => f.fileType === 'excel' && f.excelSheets)
                      .map((excelItem) => (
                        <div
                          key={excelItem.id}
                          className="flex flex-wrap items-center gap-1.5 pt-1"
                        >
                          {excelItem.excelSheets?.map((sh) => (
                            <button
                              key={sh}
                              type="button"
                              onClick={() => {
                                setUploadedFiles((prev) =>
                                  prev.map((f) =>
                                    f.id === excelItem.id
                                      ? { ...f, selectedExcelSheet: sh }
                                      : f
                                  )
                                );
                                setSettings((s) => ({
                                  ...s,
                                  excelSheetName: sh,
                                }));
                              }}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                                excelItem.selectedExcelSheet === sh
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {sh}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setSettings((s) => ({
                                ...s,
                                excelFitColumns: !s.excelFitColumns,
                              }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                              settings.excelFitColumns
                                ? 'bg-cyan-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {t.excelFitCols}
                          </button>
                        </div>
                      ))}

                  {hasImages && (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {(
                        [
                          { id: 'fit', label: t.imgFit },
                          { id: 'fill', label: t.imgFill },
                          { id: 'original', label: t.imgOriginal },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({
                              ...s,
                              imageScaleMode: mode.id,
                            }))
                          }
                          className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            settings.imageScaleMode === mode.id
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Button-Only Control Grid (Opens Clean Popups / Bottom Sheets) */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* 1. Paper Size & Orientation + Auto-Fit */}
                <button
                  type="button"
                  onClick={() => setActiveModal('size')}
                  className="flex flex-col items-start gap-2 p-4 rounded-2xl bg-white dark:bg-[#1e293b]/85 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all text-start shadow-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <Maximize className="w-5 h-5 text-emerald-500" />
                    <span className="text-[11px] font-mono font-bold text-cyan-600 dark:text-cyan-400">
                      {settings.paperSize}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {t.btnSize}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {orientLabel} · {settings.autoFitMargins ? 'Auto-Fit' : ''}
                    </div>
                  </div>
                </button>

                {/* 2. Sides (Simplex / Duplex Visual Diagrams) */}
                <button
                  type="button"
                  onClick={() => setActiveModal('sides')}
                  className="flex flex-col items-start gap-2 p-4 rounded-2xl bg-white dark:bg-[#1e293b]/85 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all text-start shadow-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <BookOpen className="w-5 h-5 text-cyan-500" />
                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      {settings.duplexMode === 'simplex' ? '1×' : '2×'}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {t.btnSides}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                      {sidesLabel}
                    </div>
                  </div>
                </button>

                {/* 3. Repeat (1x / 2x / 4x) & Layout (N-Up / Booklet / Poster) */}
                <button
                  type="button"
                  onClick={() => setActiveModal('layout')}
                  className="flex flex-col items-start gap-2 p-4 rounded-2xl bg-white dark:bg-[#1e293b]/85 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all text-start shadow-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <Repeat className="w-5 h-5 text-emerald-500" />
                    <span className="text-[11px] font-mono font-bold text-cyan-600 dark:text-cyan-400">
                      {layoutLabel}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {t.btnRepeat}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      1× / 2× / 4× · N-Up
                    </div>
                  </div>
                </button>

                {/* 4. Color & 3 Quality Levels */}
                <button
                  type="button"
                  onClick={() => setActiveModal('quality')}
                  className="flex flex-col items-start gap-2 p-4 rounded-2xl bg-white dark:bg-[#1e293b]/85 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all text-start shadow-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <Palette className="w-5 h-5 text-cyan-500" />
                    <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {settings.colorMode === 'color' ? 'RGB' : 'B&W'}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {t.btnQuality}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                      {qualityLabel}
                    </div>
                  </div>
                </button>

                {/* 5. Copies & Page Range */}
                <button
                  type="button"
                  onClick={() => setActiveModal('copies')}
                  className="flex flex-col items-start gap-2 p-4 rounded-2xl bg-white dark:bg-[#1e293b]/85 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all text-start shadow-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <Copy className="w-5 h-5 text-emerald-500" />
                    <span className="text-[11px] font-mono font-bold text-cyan-600 dark:text-cyan-400">
                      ×{settings.copies}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {t.btnCopies}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {settings.collate ? t.collateOn : t.collateOff}
                    </div>
                  </div>
                </button>

                {/* 6. Active Printer Selector */}
                <button
                  type="button"
                  onClick={() => setActiveModal('printer')}
                  className="flex flex-col items-start gap-2 p-4 rounded-2xl bg-white dark:bg-[#1e293b]/85 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all text-start shadow-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <Printer className="w-5 h-5 text-cyan-500" />
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      {activePrinter.ipAddress}
                    </span>
                  </div>
                  <div className="w-full">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {t.btnPrinter}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {activePrinter.name}
                    </div>
                  </div>
                </button>
              </div>

              {/* Quick Orientation & Auto-Fit Instant Bar */}
              <div className="p-3 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="grid grid-cols-3 gap-1.5 flex-1">
                  {(
                    [
                      { id: 'auto', label: t.orientAuto, icon: Sparkles },
                      { id: 'portrait', label: t.orientPortrait, icon: RectangleVertical },
                      { id: 'landscape', label: t.orientLandscape, icon: RectangleHorizontal },
                    ] as const
                  ).map((o) => {
                    const Icon = o.icon;
                    const active = settings.orientation === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, orientation: o.id }))
                        }
                        className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{o.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSettings((s) => ({
                      ...s,
                      autoFitMargins: !s.autoFitMargins,
                    }))
                  }
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    settings.autoFitMargins
                      ? 'bg-cyan-600 border-cyan-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.autoFitLabel}
                </button>
              </div>

              {/* Primary Print Execution Actions */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#1e293b]/90 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-xs">
                <button
                  type="button"
                  disabled={!imposedResult || isProcessing}
                  onClick={() => handleNativePrint()}
                  className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-base font-bold shadow-md transition-all cursor-pointer"
                >
                  <Printer className="w-5 h-5" />
                  <span>{t.btnPrint}</span>
                </button>

                {/* Manual Duplex 2-Step Buttons when Manual Duplex is selected */}
                {settings.duplexMode === 'manual-duplex' && imposedResult && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!imposedResult.oddPagesPdfBytes}
                      onClick={() =>
                        handleNativePrint(
                          imposedResult.oddPagesPdfBytes,
                          ' - Step 1'
                        )
                      }
                      className="py-2.5 px-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                    >
                      {t.manualStep1}
                    </button>
                    <button
                      type="button"
                      disabled={!imposedResult.evenReversedPdfBytes}
                      onClick={() =>
                        handleNativePrint(
                          imposedResult.evenReversedPdfBytes,
                          ' - Step 2'
                        )
                      }
                      className="py-2.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold cursor-pointer"
                    >
                      {t.manualStep2}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={!imposedResult || isProcessing}
                    onClick={handleDirectLanPrint}
                    className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-100 dark:bg-[#0f172a] hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    <Send className="w-4 h-4 text-cyan-500" />
                    <span>{t.btnLanPrint}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!imposedResult || isProcessing}
                    onClick={handleMobileSharePrint}
                    className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-100 dark:bg-[#0f172a] hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-emerald-500" />
                    <span>{t.btnShare}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!imposedResult || isProcessing}
                    onClick={handleSaveImposedPdf}
                    className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-100 dark:bg-[#0f172a] hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-40 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-500" />
                    <span>{t.btnSavePdf}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT / CENTER PREVIEW STAGE (8 cols): Live WYSIWYG Sheet Preview */}
            <div className="lg:col-span-8 lg:sticky lg:top-20">
              <SheetPreviewCanvas
                lang={lang}
                imposedResult={imposedResult}
                settings={settings}
                isProcessing={isProcessing}
                currentSheet={currentSheet}
                onSheetChange={setCurrentSheet}
                onLoadSample={handleLoadSampleDocument}
                onTriggerUpload={() => fileInputRef.current?.click()}
              />
            </div>
          </div>
        )}
      </main>

      {/* Collapsible Side Drawer Menu */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-white dark:bg-[#0f172a] border-e border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-2xl">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {t.appName}
                </span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('studio');
                    setDrawerOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold cursor-pointer ${
                    activeTab === 'studio'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Printer className="w-5 h-5" />
                  <span>{t.navPrint}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('printers');
                    setDrawerOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold cursor-pointer ${
                    activeTab === 'printers'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Grid className="w-5 h-5" />
                  <span>
                    {t.navPrinters} ({printers.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('logs');
                    setDrawerOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold cursor-pointer ${
                    activeTab === 'logs'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <History className="w-5 h-5" />
                  <span>
                    {t.navLogs} ({logs.length})
                  </span>
                </button>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
                  }
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    {theme === 'dark' ? (
                      <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Moon className="w-4 h-4 text-slate-700" />
                    )}
                    <span>{theme === 'dark' ? t.themeLight : t.themeDark}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-cyan-500" />
                    <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    downloadLocalPrintBridgeScript();
                    setDrawerOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-cyan-700 dark:text-cyan-300 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{t.downloadBridge}</span>
                </button>
              </div>
            </div>

            <div className="text-[11px] text-slate-400 text-center">
              {t.footerAttribution}
            </div>
          </aside>
        </div>
      )}

      {/* POPUP MODALS / BOTTOM SHEETS FOR BUTTON-ONLY CONTROLS */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {activeModal === 'size'
                  ? t.btnSize
                  : activeModal === 'sides'
                  ? t.btnSides
                  : activeModal === 'layout'
                  ? t.btnRepeat
                  : activeModal === 'quality'
                  ? t.btnQuality
                  : activeModal === 'copies'
                  ? t.btnCopies
                  : activeModal === 'printer'
                  ? t.btnPrinter
                  : t.navSettings}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 1. SIZE & ORIENTATION MODAL */}
            {activeModal === 'size' && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(PAPER_DIMENSIONS) as PaperSizeKey[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, paperSize: k }))
                      }
                      className={`py-3 px-2 rounded-xl border text-center cursor-pointer transition-colors ${
                        settings.paperSize === k
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="text-sm font-mono font-bold">{k}</div>
                      <div className="text-[10px] opacity-80 font-mono">
                        {PAPER_DIMENSIONS[k].widthMm}×{PAPER_DIMENSIONS[k].heightMm}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: t.orientAuto, icon: Sparkles },
                      {
                        id: 'portrait',
                        label: t.orientPortrait,
                        icon: RectangleVertical,
                      },
                      {
                        id: 'landscape',
                        label: t.orientLandscape,
                        icon: RectangleHorizontal,
                      },
                    ] as Array<{
                      id: PaperOrientation;
                      label: string;
                      icon: typeof Sparkles;
                    }>
                  ).map((o) => {
                    const Icon = o.icon;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, orientation: o.id }))
                        }
                        className={`flex flex-col items-center gap-1.5 py-3 rounded-xl border text-xs font-bold cursor-pointer ${
                          settings.orientation === o.id
                            ? 'bg-cyan-600 border-cyan-600 text-white'
                            : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        <span>{o.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSettings((s) => ({
                      ...s,
                      autoFitMargins: !s.autoFitMargins,
                    }))
                  }
                  className={`w-full flex items-center justify-between p-3.5 rounded-xl border text-sm font-bold cursor-pointer ${
                    settings.autoFitMargins
                      ? 'bg-emerald-600/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <span>{t.autoFitLabel}</span>
                  <Check
                    className={`w-5 h-5 ${
                      settings.autoFitMargins ? 'opacity-100' : 'opacity-25'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* 2. SIDES (DUPLEX) MODAL WITH VISUAL SVG DIAGRAMS */}
            {activeModal === 'sides' && (
              <div className="space-y-2.5">
                {(
                  [
                    { id: 'simplex', label: t.simplex },
                    { id: 'duplex-long', label: t.duplexLong },
                    { id: 'duplex-short', label: t.duplexShort },
                    { id: 'manual-duplex', label: t.manualDuplex },
                  ] as Array<{ id: DuplexMode; label: string }>
                ).map((item) => {
                  const active = settings.duplexMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSettings((s) => ({ ...s, duplexMode: item.id }));
                        setActiveModal(null);
                      }}
                      className={`w-full flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer ${
                        active
                          ? 'bg-emerald-600/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <DuplexDiagram mode={item.id} active={active} />
                        <span className="text-sm font-bold">{item.label}</span>
                      </div>
                      {active && <Check className="w-5 h-5 text-emerald-500" />}
                    </button>
                  );
                })}
              </div>
            )}

            {/* 3. REPEAT (1x/2x/4x) & LAYOUT (N-UP / BOOKLET / POSTER) MODAL */}
            {activeModal === 'layout' && (
              <div className="space-y-4">
                {/* 4 Layout Mode Visual Tabs */}
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'repeat', label: t.tabRepeat },
                      { id: 'nup', label: t.tabNup },
                      { id: 'booklet', label: t.tabBooklet },
                      { id: 'poster', label: t.tabPoster },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, layoutMode: m.id }))
                      }
                      className={`flex flex-col items-center gap-1 py-2.5 px-1 rounded-xl border text-xs font-bold cursor-pointer ${
                        settings.layoutMode === m.id
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <LayoutModeIcon mode={m.id} />
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>

                {/* REPEAT: 1x / 2x / 4x Same-Page Repeat */}
                {settings.layoutMode === 'repeat' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2.5">
                      {(
                        [
                          { count: 1, label: t.repeat1x },
                          { count: 2, label: t.repeat2x },
                          { count: 4, label: t.repeat4x },
                        ] as Array<{ count: RepeatCount; label: string }>
                      ).map((r) => (
                        <button
                          key={r.count}
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({ ...s, repeatCount: r.count }))
                          }
                          className={`flex flex-col items-center gap-2 py-4 px-2 rounded-2xl border text-xs font-bold cursor-pointer ${
                            settings.repeatCount === r.count
                              ? 'bg-emerald-600/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <RepeatDiagram count={r.count} />
                          <span>{r.label}</span>
                        </button>
                      ))}
                    </div>

                    {settings.repeatCount > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({
                            ...s,
                            repeatCutMarks: !s.repeatCutMarks,
                          }))
                        }
                        className={`w-full flex items-center justify-between p-3 rounded-xl border text-xs font-bold cursor-pointer ${
                          settings.repeatCutMarks
                            ? 'bg-cyan-600/15 border-cyan-500 text-cyan-700 dark:text-cyan-300'
                            : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <span>{t.cutMarks}</span>
                        <Check
                          className={`w-4 h-4 ${
                            settings.repeatCutMarks ? 'opacity-100' : 'opacity-25'
                          }`}
                        />
                      </button>
                    )}
                  </div>
                )}

                {/* N-UP: 1, 2, 4, 6, 8, 9, 16 */}
                {settings.layoutMode === 'nup' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-4 gap-2">
                      {([1, 2, 4, 6, 8, 9, 16] as NUpPages[]).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({ ...s, nUpPages: n }))
                          }
                          className={`py-3 rounded-xl font-mono text-sm font-bold border cursor-pointer ${
                            settings.nUpPages === n
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, readingDirection: 'rtl' }))
                        }
                        className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          settings.readingDirection === 'rtl'
                            ? 'bg-cyan-600 border-cyan-600 text-white'
                            : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.dirRtl}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, readingDirection: 'ltr' }))
                        }
                        className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          settings.readingDirection === 'ltr'
                            ? 'bg-cyan-600 border-cyan-600 text-white'
                            : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.dirLtr}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          nUpBorders: !s.nUpBorders,
                        }))
                      }
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-xs font-bold cursor-pointer ${
                        settings.nUpBorders
                          ? 'bg-emerald-600/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span>{t.pageBorders}</span>
                      <Check
                        className={`w-4 h-4 ${
                          settings.nUpBorders ? 'opacity-100' : 'opacity-25'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* BOOKLET: RTL / LTR */}
                {settings.layoutMode === 'booklet' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, bookletDirection: 'rtl' }))
                      }
                      className={`py-4 rounded-2xl border text-sm font-bold cursor-pointer ${
                        settings.bookletDirection === 'rtl'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {t.bookletRtl}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, bookletDirection: 'ltr' }))
                      }
                      className={`py-4 rounded-2xl border text-sm font-bold cursor-pointer ${
                        settings.bookletDirection === 'ltr'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {t.bookletLtr}
                    </button>
                  </div>
                )}

                {/* POSTER: 2x2 */}
                {settings.layoutMode === 'poster' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700">
                      <span className="text-xs font-bold">{t.posterPage}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({
                              ...s,
                              posterTargetPage: Math.max(
                                1,
                                s.posterTargetPage - 1
                              ),
                            }))
                          }
                          className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-mono font-bold text-sm px-2">
                          {settings.posterTargetPage}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({
                              ...s,
                              posterTargetPage: Math.min(
                                imposedResult?.totalSourcePages || 99,
                                s.posterTargetPage + 1
                              ),
                            }))
                          }
                          className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({
                            ...s,
                            posterOverlapMm: s.posterOverlapMm > 0 ? 0 : 5,
                          }))
                        }
                        className={`py-3 rounded-xl border text-xs font-bold cursor-pointer ${
                          settings.posterOverlapMm > 0
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.posterOverlap}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({
                            ...s,
                            posterCutMarks: !s.posterCutMarks,
                          }))
                        }
                        className={`py-3 rounded-xl border text-xs font-bold cursor-pointer ${
                          settings.posterCutMarks
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.cutMarks}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 4. COLOR & 3 QUALITY LEVELS MODAL */}
            {activeModal === 'quality' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, colorMode: 'color' }))
                    }
                    className={`py-4 rounded-2xl border text-sm font-bold cursor-pointer ${
                      settings.colorMode === 'color'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {t.colorFull}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, colorMode: 'grayscale' }))
                    }
                    className={`py-4 rounded-2xl border text-sm font-bold cursor-pointer ${
                      settings.colorMode === 'grayscale'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {t.colorGray}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'draft', label: t.qualityDraft, dpi: '100 DPI' },
                      {
                        id: 'standard',
                        label: t.qualityStandard,
                        dpi: '180 DPI',
                      },
                      { id: 'high', label: t.qualityHigh, dpi: '300 DPI' },
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, quality: q.id }))
                      }
                      className={`py-3 px-2 rounded-xl border text-center cursor-pointer ${
                        settings.quality === q.id
                          ? 'bg-cyan-600 border-cyan-600 text-white'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">{q.label}</div>
                      <div className="text-[10px] font-mono opacity-80 mt-0.5">
                        {q.dpi}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 5. COPIES & PAGE RANGE MODAL */}
            {activeModal === 'copies' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700">
                  <span className="text-sm font-bold">{t.copiesCount}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          copies: Math.max(1, s.copies - 1),
                        }))
                      }
                      className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="text-xl font-mono font-bold px-2">
                      {settings.copies}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          copies: Math.min(99, s.copies + 1),
                        }))
                      }
                      className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, collate: true }))}
                    className={`py-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      settings.collate
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {t.collateOn}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, collate: false }))
                    }
                    className={`py-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      !settings.collate
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {t.collateOff}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: t.rangeAll },
                      { id: 'current', label: t.rangeCurrent },
                      { id: 'custom', label: t.rangeCustom },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, pageRangeMode: r.id }))
                      }
                      className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        settings.pageRangeMode === r.id
                          ? 'bg-cyan-600 border-cyan-600 text-white'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                {settings.pageRangeMode === 'custom' && (
                  <input
                    type="text"
                    value={settings.customPageRange}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        customPageRange: e.target.value,
                      }))
                    }
                    placeholder="1-3, 5"
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-slate-900 dark:text-white font-mono"
                  />
                )}
              </div>
            )}

            {/* 6. PRINTER SELECTOR MODAL */}
            {activeModal === 'printer' && (
              <div className="space-y-3">
                {printers.map((p) => {
                  const selected = activePrinter.id === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between p-3.5 rounded-2xl border transition-colors ${
                        selected
                          ? 'bg-emerald-600/15 border-emerald-500'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectPrinter(p);
                          setActiveModal(null);
                        }}
                        className="flex items-center gap-3 text-start flex-1 cursor-pointer"
                      >
                        <Printer
                          className={`w-5 h-5 ${
                            selected ? 'text-emerald-500' : 'text-slate-400'
                          }`}
                        />
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {p.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {p.ipAddress} · {p.isColor ? t.colorFull : t.colorGray}
                          </div>
                        </div>
                      </button>

                      {p.ipAddress && (
                        <a
                          href={`http://${p.ipAddress}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-lg text-cyan-600 dark:text-cyan-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setActiveModal(null);
                    setActiveTab('printers');
                  }}
                  className="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                >
                  {t.scanNetwork} / {t.navPrinters}
                </button>
              </div>
            )}

            {/* 7. MOBILE SETTINGS HUB MODAL */}
            {activeModal === 'settingsHub' && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveModal('size')}
                  className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Maximize className="w-6 h-6 text-emerald-500" />
                  <span className="text-xs font-bold">{t.btnSize}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal('sides')}
                  className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <BookOpen className="w-6 h-6 text-cyan-500" />
                  <span className="text-xs font-bold">{t.btnSides}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal('layout')}
                  className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Layers className="w-6 h-6 text-emerald-500" />
                  <span className="text-xs font-bold">{t.btnRepeat}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal('quality')}
                  className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Palette className="w-6 h-6 text-cyan-500" />
                  <span className="text-xs font-bold">{t.btnQuality}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal('copies')}
                  className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Copy className="w-6 h-6 text-emerald-500" />
                  <span className="text-xs font-bold">{t.btnCopies}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal('printer')}
                  className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Printer className="w-6 h-6 text-cyan-500" />
                  <span className="text-xs font-bold">{t.btnPrinter}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="mt-4 w-full py-3 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-sm font-bold cursor-pointer"
            >
              {t.closeBtn}
            </button>
          </div>
        </div>
      )}

      {/* REAL PRINT EXECUTION CONFIRMATION MODAL: "تم الطباعة بنجاح ✓" */}
      {printSuccessInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setPrintSuccessInfo(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1e293b] border border-emerald-500/50 p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-emerald-500/15 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-500" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t.printSuccessTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t.printSuccessSub}
            </p>
            <div className="mt-4 p-3 rounded-2xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums space-y-1">
              <div className="font-bold text-slate-800 dark:text-slate-100">
                {printSuccessInfo.printerName}
              </div>
              <div className="text-emerald-600 dark:text-emerald-400">
                {printSuccessInfo.paperSize} · {printSuccessInfo.sheets}{' '}
                {t.sheetsCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPrintSuccessInfo(null)}
              className="mt-5 w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
            >
              {t.closeBtn}
            </button>
          </div>
        </div>
      )}

      {/* Mobile & Tablet Persistent Bottom Navigation Bar (4 Tabs) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around bg-white/95 dark:bg-[#0b1120]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 py-2 px-2">
        <button
          type="button"
          onClick={() => {
            setActiveTab('studio');
            setActiveModal(null);
          }}
          className={`flex flex-col items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'studio' && !activeModal
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Printer className="w-5 h-5" />
          <span>{t.navPrint}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('studio');
            setActiveModal('settingsHub');
          }}
          className={`flex flex-col items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
            activeModal === 'settingsHub'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Sliders className="w-5 h-5" />
          <span>{t.navSettings}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveModal(null);
            setActiveTab('printers');
          }}
          className={`flex flex-col items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'printers'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <AlignJustify className="w-5 h-5" />
          <span>{t.navPrinters}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveModal(null);
            setActiveTab('logs');
          }}
          className={`flex flex-col items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'logs'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <History className="w-5 h-5" />
          <span>{t.navLogs}</span>
        </button>
      </nav>

      {/* iOS Safari Guided Install Modal */}
      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {lang === 'ar'
                ? 'تثبيت Print Amir'
                : 'Install Print Amir'}
            </h3>
            <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'ar'
                ? 'اضغط مشاركة (Share) ثم إضافة إلى الشاشة الرئيسية (Add to Home Screen).'
                : 'Tap Share in Safari, then tap Add to Home Screen.'}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              {t.closeBtn}
            </button>
          </div>
        </div>
      )}

      {/* Minimal Attribution Footer */}
      <footer className="py-4 px-6 border-t border-slate-200 dark:border-slate-800/80 text-center text-xs text-slate-500 dark:text-slate-400">
        {t.footerAttribution}
      </footer>
    </div>
  );
}
