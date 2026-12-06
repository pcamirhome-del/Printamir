/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Grid,
  History,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Printer,
  Send,
  Share2,
  Sliders,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { SheetPreviewCanvas } from './components/SheetPreviewCanvas';
import { PrintersManagerView } from './components/PrintersManagerView';
import { PrintLogsView } from './components/PrintLogsView';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { translations } from './i18n/translations';
import {
  addPrintLog,
  BUILT_IN_PRINTERS,
  clearAllPrintLogs,
  deleteCustomPrinter,
  deletePrintLog,
  enablePersistentLocalCache,
  onPrintersSnapshot,
  onPrintLogsSnapshot,
  saveCustomPrinter,
} from './services/db';
import {
  buildUnifiedSourcePdf,
  createSample4PagePdfFile,
  detectFileType,
  inspectExcelSheets,
} from './services/documentParser';
import { compressImageFileToWebp } from './services/mediaCompressor';
import {
  generateImposedPdf,
  renderFirstSheetThumbnail,
} from './services/impositionEngine';
import {
  downloadPdfBytes,
  printPdfViaNativeSpooler,
  sendToLocalLanBridge,
  sharePdfViaMobileService,
} from './services/printExecution';
import {
  ImposedOutputResult,
  Language,
  NUpPages,
  PAPER_DIMENSIONS,
  PaperSizeKey,
  PrinterProfile,
  PrintLogEntry,
  PrintSettings,
  UploadedFileItem,
} from './types/print';

type ActiveTab = 'studio' | 'printers' | 'logs';

const DEFAULT_SETTINGS: PrintSettings = {
  paperSize: 'A4',
  orientation: 'auto',
  duplexMode: 'simplex',
  layoutMode: 'nup',
  nUpPages: 1,
  nUpBorders: true,
  readingDirection: 'rtl',
  bookletDirection: 'rtl',
  posterTargetPage: 1,
  posterOverlapMm: 5,
  posterCutMarks: true,
  imageScaleMode: 'fit',
  excelFitColumns: true,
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
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [now, setNow] = useState<Date>(() => new Date());

  // Files & PDF Engine State
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
  const [settings, setSettings] = useState<PrintSettings>(DEFAULT_SETTINGS);
  const [sourcePdfBytes, setSourcePdfBytes] = useState<Uint8Array | null>(null);
  const [imposedResult, setImposedResult] = useState<ImposedOutputResult | null>(null);
  const [currentSheet, setCurrentSheet] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Printers & History State
  const [printers, setPrinters] = useState<PrinterProfile[]>(BUILT_IN_PRINTERS);
  const [activePrinter, setActivePrinter] = useState<PrinterProfile>(BUILT_IN_PRINTERS[0]);
  const [logs, setLogs] = useState<PrintLogEntry[]>([]);
  const [showIOSGuide, setShowIOSGuide] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const t = translations[lang];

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

  // Real-time reactive subscriptions (onSnapshot pattern) with unsubscribe cleanup on unmount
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

  // Auto-load the 4-Page Calibration Sample on initial launch so the live WYSIWYG engine is immediately interactive
  useEffect(() => {
    let mounted = true;
    createSample4PagePdfFile().then((sampleFile) => {
      if (!mounted) return;
      setUploadedFiles([
        {
          id: 'sample-4p',
          file: sampleFile,
          name: sampleFile.name,
          size: sampleFile.size,
          fileType: 'pdf',
        },
      ]);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const showNotice = useCallback((msg: string) => {
    setStatusToast(msg);
    setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  // Rebuild unified source PDF when uploaded files or format-level conversion options change
  useEffect(() => {
    let cancelled = false;

    async function buildSource() {
      if (uploadedFiles.length === 0) {
        setSourcePdfBytes(null);
        setImposedResult(null);
        return;
      }
      setIsProcessing(true);
      try {
        const bytes = await buildUnifiedSourcePdf(uploadedFiles, settings);
        if (!cancelled) {
          setSourcePdfBytes(bytes);
        }
      } catch (err) {
        if (!cancelled) {
          showNotice(
            err instanceof Error ? err.message : 'Failed to parse document'
          );
        }
      } finally {
        if (!cancelled) {
          setIsProcessing(false);
        }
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
    settings.imageScaleMode,
    settings.excelFitColumns,
    settings.excelSheetName,
    showNotice,
  ]);

  // Re-run mathematical imposition whenever sourcePdfBytes or print settings change
  useEffect(() => {
    let cancelled = false;

    async function runImposition() {
      if (!sourcePdfBytes) {
        setImposedResult(null);
        return;
      }
      setIsProcessing(true);
      try {
        const result = await generateImposedPdf(
          sourcePdfBytes,
          settings,
          currentSheet
        );
        if (!cancelled) {
          setImposedResult(result);
          setCurrentSheet((prev) =>
            Math.max(1, Math.min(result.totalOutputSheets, prev))
          );
        }
      } catch (err) {
        if (!cancelled) {
          showNotice(
            err instanceof Error ? err.message : 'Imposition calculation error'
          );
        }
      } finally {
        if (!cancelled) {
          setIsProcessing(false);
        }
      }
    }

    runImposition();

    return () => {
      cancelled = true;
    };
  }, [
    sourcePdfBytes,
    settings.paperSize,
    settings.orientation,
    settings.duplexMode,
    settings.layoutMode,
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
    currentSheet,
    showNotice,
  ]);

  const handleSelectPrinter = (printer: PrinterProfile) => {
    setActivePrinter(printer);
    // When Kyocera TASKalfa 5002i or any Monochrome printer is selected, automatically switch Color Mode to Black & White
    if (!printer.isColor && settings.colorMode !== 'grayscale') {
      setSettings((prev) => ({ ...prev, colorMode: 'grayscale' }));
      showNotice(
        lang === 'ar'
          ? `تم اختيار ${printer.name} — تم التبديل تلقائياً إلى وضع الأبيض والأسود (Monochrome)`
          : `Selected ${printer.name} — Automatically switched Color Mode to Black & White`
      );
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const newItems: UploadedFileItem[] = [];

    for (const rawFile of Array.from(fileList)) {
      const fileType = detectFileType(rawFile);
      let processedFile = rawFile;
      let excelSheets: string[] | undefined;
      let selectedExcelSheet: string | undefined;

      if (fileType === 'image') {
        // Client-side Canvas compression to WebP (<= 100KB) before processing
        processedFile = await compressImageFileToWebp(rawFile, 100 * 1024);
      } else if (fileType === 'excel') {
        excelSheets = await inspectExcelSheets(rawFile);
        selectedExcelSheet = excelSheets[0];
      }

      newItems.push({
        id: `${processedFile.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file: processedFile,
        name: processedFile.name,
        size: processedFile.size,
        fileType,
        excelSheets,
        selectedExcelSheet,
      });
    }

    setUploadedFiles((prev) => {
      // Replace sample file if it was the only item
      const filtered = prev.filter((item) => item.id !== 'sample-4p');
      return [...filtered, ...newItems];
    });
    setCurrentSheet(1);
  };

  const handleLoadSampleDocument = async () => {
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

    // 0ms Optimistic UI update before IndexedDB transaction finishes
    setLogs((prev) => [entry, ...prev]);
    await addPrintLog(entry);
  };

  const handleNativePrint = async (customBytes?: Uint8Array, labelSuffix = '') => {
    if (!imposedResult) return;
    const targetBytes = customBytes || imposedResult.finalPdfBytes;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir-Document.pdf';
    await logCompletedPrintJob();
    await printPdfViaNativeSpooler(
      targetBytes,
      settings.paperSize,
      imposedResult.isLandscape,
      `${primaryName}${labelSuffix}`
    );
  };

  const handleDirectLanPrint = async () => {
    if (!imposedResult) return;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir-Document.pdf';
    const res = await sendToLocalLanBridge(
      imposedResult.finalPdfBytes,
      activePrinter,
      primaryName
    );
    showNotice(res.message);
    if (res.ok) {
      await logCompletedPrintJob();
    }
  };

  const handleMobileSharePrint = async () => {
    if (!imposedResult) return;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir-Document.pdf';
    await logCompletedPrintJob();
    await sharePdfViaMobileService(
      imposedResult.finalPdfBytes,
      primaryName,
      activePrinter
    );
  };

  const handleSaveImposedPdf = async () => {
    if (!imposedResult) return;
    const primaryName = uploadedFiles[0]?.name || 'Print-Amir-Document.pdf';
    downloadPdfBytes(imposedResult.finalPdfBytes, primaryName);
    await logCompletedPrintJob();
    showNotice(
      lang === 'ar'
        ? 'تم حفظ ملف PDF المفروض والجاهز للطباعة وتسجيله في السجلات'
        : 'Downloaded imposed print-ready PDF and logged job to IndexedDB'
    );
  };

  const formattedClock = now.toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const formattedDate = now.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const hasImages = uploadedFiles.some((f) => f.fileType === 'image');
  const hasExcel = uploadedFiles.some((f) => f.fileType === 'excel');

  return (
    <div className="min-h-screen flex flex-col bg-[#0b1120] text-slate-100">
      {/* Top Bar Contract: 3 Clean Zones separated by gap-8 */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 py-3.5 bg-[#0b1120]/90 backdrop-blur-md border-b border-slate-800/90">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('studio');
          }}
          className="text-lg font-bold tracking-tight text-emerald-400 whitespace-nowrap shrink-0"
        >
          {t.appName}
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'studio'
                ? 'text-emerald-400 border-b-2 border-emerald-400 font-semibold'
                : 'hover:text-white'
            }`}
          >
            {t.navStudio}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('printers')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'printers'
                ? 'text-emerald-400 border-b-2 border-emerald-400 font-semibold'
                : 'hover:text-white'
            }`}
          >
            {t.navPrinters} ({printers.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'logs'
                ? 'text-emerald-400 border-b-2 border-emerald-400 font-semibold'
                : 'hover:text-white'
            }`}
          >
            {t.navLogs} ({logs.length})
          </button>
        </nav>

        {/* Zone 3: Language Switcher & PWA Install Action */}
        <div className="flex items-center gap-3 shrink-0">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.installApp}
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.installIOS}
            </button>
          )}
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1e293b] hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-cyan-400" />
            <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
          </button>
        </div>
      </header>

      {/* Secondary Workspace Context Bar: Active Printer + Live 12-Hour Digital Clock & Date */}
      <div className="bg-[#0f172a]/90 border-b border-slate-800/80 px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-400">{t.activePrinter}:</span>
          <button
            type="button"
            onClick={() => setActiveTab('printers')}
            className="flex items-center gap-2 text-slate-100 hover:text-emerald-400 font-semibold transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4 text-emerald-400" />
            <span>{activePrinter.name}</span>
            <span className="font-mono tabular-nums text-cyan-400">
              ({activePrinter.ipAddress} · {activePrinter.hostname})
            </span>
          </button>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span
            className={`font-medium ${
              activePrinter.isColor ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {activePrinter.isColor ? t.colorPrinterBadge : t.monochromeNotice}
          </span>
        </div>

        {/* Live 12-Hour Digital Clock & Date */}
        <div className="flex items-center gap-2 font-mono tabular-nums text-slate-300">
          <Clock className="w-3.5 h-3.5 text-cyan-400" />
          <span>{formattedClock}</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-slate-400">{formattedDate}</span>
        </div>
      </div>

      {/* Offline Mode Indicator Banner */}
      {!isOnline && (
        <div className="bg-amber-950/80 border-b border-amber-700/50 px-6 py-2 flex items-center justify-center gap-2 text-xs text-amber-200">
          <WifiOff className="w-4 h-4 text-amber-400" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {/* Transient Feedback Toast */}
      {statusToast && (
        <div className="fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#1e293b] border border-emerald-500/60 text-xs font-medium text-slate-100 shadow-2xl">
          <span>{statusToast}</span>
          <button
            type="button"
            onClick={() => setStatusToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-6 pb-20 md:pb-8">
        {activeTab === 'printers' ? (
          <PrintersManagerView
            lang={lang}
            printers={printers}
            activePrinter={activePrinter}
            onSelectPrinter={(p) => {
              handleSelectPrinter(p);
            }}
            onSaveCustomPrinter={async (newP) => {
              // 0ms Optimistic UI update
              setPrinters((prev) => [...prev.filter((p) => p.id !== newP.id), newP]);
              await saveCustomPrinter(newP);
            }}
            onDeleteCustomPrinter={async (id) => {
              // 0ms Optimistic UI update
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
              // 0ms Optimistic UI update
              setLogs((prev) => prev.filter((l) => l.id !== id));
              await deletePrintLog(id);
            }}
            onClearAllLogs={async () => {
              // 0ms Optimistic UI update
              setLogs([]);
              await clearAllPrintLogs();
            }}
          />
        ) : (
          /* 3-Column Print Studio Layout */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN (4 cols): File Upload & Complete Print Engine Settings */}
            <div className="lg:col-span-4 space-y-5">
              {/* 1. Drag & Drop Multi-Format File Upload Card */}
              <section className="p-4 rounded-xl bg-[#1e293b]/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                    <Upload className="w-4 h-4 text-emerald-400" />
                    <span>{t.uploadTitle}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadSampleDocument}
                    className="text-xs text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                  >
                    {t.loadSampleDoc}
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.xls,.csv"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />

                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFilesSelected(e.dataTransfer.files);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-emerald-500/70 rounded-xl p-4 text-center bg-[#0f172a]/70 hover:bg-[#0f172a] transition-colors cursor-pointer"
                >
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {t.uploadHint}
                  </p>
                  <span className="inline-block mt-2.5 px-3.5 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold">
                    {t.browseFiles}
                  </span>
                </div>

                {/* Uploaded Files Queue */}
                {uploadedFiles.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>
                        {t.uploadedFiles} ({uploadedFiles.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setUploadedFiles([])}
                        className="text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        {t.clearAllFiles}
                      </button>
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1.5">
                      {uploadedFiles.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-lg bg-[#0f172a] border border-slate-800 flex flex-col gap-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {item.fileType === 'image' ? (
                                <ImageIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                              ) : item.fileType === 'excel' ? (
                                <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                              )}
                              <span className="truncate font-medium text-slate-200">
                                {item.name}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setUploadedFiles((prev) =>
                                  prev.filter((f) => f.id !== item.id)
                                )
                              }
                              className="text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Excel Sheet Selector if multi-sheet */}
                          {item.fileType === 'excel' &&
                            item.excelSheets &&
                            item.excelSheets.length > 0 && (
                              <div className="flex items-center gap-2 pt-1 border-t border-slate-800/80">
                                <span className="text-slate-400 whitespace-nowrap">
                                  {t.excelSheetLabel}
                                </span>
                                <select
                                  value={item.selectedExcelSheet}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setUploadedFiles((prev) =>
                                      prev.map((f) =>
                                        f.id === item.id
                                          ? { ...f, selectedExcelSheet: val }
                                          : f
                                      )
                                    );
                                    setSettings((s) => ({ ...s, excelSheetName: val }));
                                  }}
                                  className="flex-1 rounded bg-[#1e293b] border border-slate-700 px-2 py-1 text-slate-100"
                                >
                                  {item.excelSheets.map((sh) => (
                                    <option key={sh} value={sh}>
                                      {sh}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                        </div>
                      ))}
                    </div>

                    {/* Format-Specific Controls for Images or Excel */}
                    {hasImages && (
                      <div className="pt-2 border-t border-slate-800">
                        <label className="block text-xs text-slate-300 mb-1">
                          {t.imageScalingLabel}
                        </label>
                        <select
                          value={settings.imageScaleMode}
                          onChange={(e) =>
                            setSettings((s) => ({
                              ...s,
                              imageScaleMode: e.target
                                .value as PrintSettings['imageScaleMode'],
                            }))
                          }
                          className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                        >
                          <option value="fit">{t.scaleFit}</option>
                          <option value="fill">{t.scaleFill}</option>
                          <option value="original">{t.scaleOriginal}</option>
                        </select>
                      </div>
                    )}

                    {hasExcel && (
                      <label className="flex items-center gap-2 pt-2 border-t border-slate-800 text-xs text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.excelFitColumns}
                          onChange={(e) =>
                            setSettings((s) => ({
                              ...s,
                              excelFitColumns: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-600 text-emerald-500"
                        />
                        <span>{t.fitAllColumns}</span>
                      </label>
                    )}
                  </div>
                )}
              </section>

              {/* 2. Layout Modes (Mutually Exclusive: N-Up / Foldable Booklet / 2x2 Poster) */}
              <section className="p-4 rounded-xl bg-[#1e293b]/70 border border-slate-800 space-y-3.5">
                <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-cyan-400" />
                  <span>{t.layoutModeTitle}</span>
                </h2>

                {/* Segmented Mode Switcher */}
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0f172a] border border-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, layoutMode: 'nup' }))
                    }
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      settings.layoutMode === 'nup'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.modeNup}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, layoutMode: 'booklet' }))
                    }
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      settings.layoutMode === 'booklet'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.modeBooklet}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, layoutMode: 'poster' }))
                    }
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      settings.layoutMode === 'poster'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.modePoster}</span>
                  </button>
                </div>

                {/* Mode-Specific Controls */}
                {settings.layoutMode === 'nup' && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">
                        {t.pagesPerSheet}
                      </label>
                      <div className="grid grid-cols-7 gap-1.5">
                        {([1, 2, 4, 6, 8, 9, 16] as NUpPages[]).map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              setSettings((s) => ({ ...s, nUpPages: n }))
                            }
                            className={`py-2 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer ${
                              settings.nUpPages === n
                                ? 'bg-emerald-600/25 border-emerald-500 text-emerald-300'
                                : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    {settings.nUpPages > 1 && (
                      <>
                        <div>
                          <label className="block text-xs text-slate-300 mb-1">
                            {t.readingDirection}
                          </label>
                          <select
                            value={settings.readingDirection}
                            onChange={(e) =>
                              setSettings((s) => ({
                                ...s,
                                readingDirection: e.target.value as 'rtl' | 'ltr',
                              }))
                            }
                            className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                          >
                            <option value="rtl">{t.dirRtl}</option>
                            <option value="ltr">{t.dirLtr}</option>
                          </select>
                        </div>

                        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settings.nUpBorders}
                            onChange={(e) =>
                              setSettings((s) => ({
                                ...s,
                                nUpBorders: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-600 text-emerald-500"
                          />
                          <span>{t.drawPageBorders}</span>
                        </label>
                      </>
                    )}
                  </div>
                )}

                {settings.layoutMode === 'booklet' && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">
                        {t.bookletType}
                      </label>
                      <select
                        value={settings.bookletDirection}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            bookletDirection: e.target.value as 'rtl' | 'ltr',
                          }))
                        }
                        className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                      >
                        <option value="rtl">{t.bookletRtl}</option>
                        <option value="ltr">{t.bookletLtr}</option>
                      </select>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {t.bookletExplain}
                    </p>
                  </div>
                )}

                {settings.layoutMode === 'poster' && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">
                        {t.posterPageSelect}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={imposedResult?.totalSourcePages || 99}
                        value={settings.posterTargetPage}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            posterTargetPage: Math.max(
                              1,
                              parseInt(e.target.value, 10) || 1
                            ),
                          }))
                        }
                        className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100 font-mono"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.posterOverlapMm > 0}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            posterOverlapMm: e.target.checked ? 5 : 0,
                          }))
                        }
                        className="rounded border-slate-600 text-emerald-500"
                      />
                      <span>{t.posterOverlap}</span>
                    </label>

                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.posterCutMarks}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            posterCutMarks: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-600 text-emerald-500"
                      />
                      <span>{t.posterCutMarks}</span>
                    </label>
                  </div>
                )}
              </section>

              {/* 3. Paper Size, Orientation & Sides (Simplex / Duplex / Manual Duplex Wizard) */}
              <section className="p-4 rounded-xl bg-[#1e293b]/70 border border-slate-800 space-y-3.5">
                <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  <span>{t.paperAndOrientation}</span>
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.paperSize}
                    </label>
                    <select
                      value={settings.paperSize}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          paperSize: e.target.value as PaperSizeKey,
                        }))
                      }
                      className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                    >
                      {(Object.keys(PAPER_DIMENSIONS) as PaperSizeKey[]).map(
                        (k) => (
                          <option key={k} value={k}>
                            {lang === 'ar'
                              ? PAPER_DIMENSIONS[k].labelAr
                              : PAPER_DIMENSIONS[k].labelEn}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.orientation}
                    </label>
                    <select
                      value={settings.orientation}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          orientation: e.target
                            .value as PrintSettings['orientation'],
                        }))
                      }
                      className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                    >
                      <option value="auto">{t.orientAuto}</option>
                      <option value="portrait">{t.orientPortrait}</option>
                      <option value="landscape">{t.orientLandscape}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.sidesTitle}
                  </label>
                  <select
                    value={settings.duplexMode}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        duplexMode: e.target.value as PrintSettings['duplexMode'],
                      }))
                    }
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                  >
                    <option value="simplex">{t.simplex}</option>
                    <option value="duplex-long">{t.duplexLong}</option>
                    <option value="duplex-short">{t.duplexShort}</option>
                    <option value="manual-duplex">{t.manualDuplex}</option>
                  </select>
                </div>
              </section>

              {/* 4. Copies, Collation & Page Range */}
              <section className="p-4 rounded-xl bg-[#1e293b]/70 border border-slate-800 space-y-3.5">
                <h2 className="text-sm font-bold text-slate-100">
                  {t.copiesAndRange}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.copiesCount}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={settings.copies}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          copies: Math.max(
                            1,
                            Math.min(99, parseInt(e.target.value, 10) || 1)
                          ),
                        }))
                      }
                      className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {t.collateLabel}
                    </label>
                    <select
                      value={settings.collate ? 'on' : 'off'}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          collate: e.target.value === 'on',
                        }))
                      }
                      className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                    >
                      <option value="on">{t.collateOn}</option>
                      <option value="off">{t.collateOff}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.pageRange}
                  </label>
                  <select
                    value={settings.pageRangeMode}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        pageRangeMode: e.target
                          .value as PrintSettings['pageRangeMode'],
                      }))
                    }
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                  >
                    <option value="all">{t.rangeAll}</option>
                    <option value="current">{t.rangeCurrent}</option>
                    <option value="custom">{t.rangeCustom}</option>
                  </select>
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
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100 font-mono"
                  />
                )}
              </section>

              {/* 5. Color Mode & 3 Real Quality Levels */}
              <section className="p-4 rounded-xl bg-[#1e293b]/70 border border-slate-800 space-y-3.5">
                <h2 className="text-sm font-bold text-slate-100">
                  {t.colorAndQuality}
                </h2>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.colorMode}
                  </label>
                  <select
                    value={settings.colorMode}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        colorMode: e.target.value as PrintSettings['colorMode'],
                      }))
                    }
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                  >
                    <option value="color">{t.colorFull}</option>
                    <option value="grayscale">{t.colorGray}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    {t.qualityLevel}
                  </label>
                  <select
                    value={settings.quality}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        quality: e.target.value as PrintSettings['quality'],
                      }))
                    }
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                  >
                    <option value="draft">{t.qualityDraft}</option>
                    <option value="standard">{t.qualityStandard}</option>
                    <option value="high">{t.qualityHigh}</option>
                  </select>
                </div>
              </section>
            </div>

            {/* CENTER COLUMN (5 cols): Live WYSIWYG Sheet Preview */}
            <div className="lg:col-span-5 lg:sticky lg:top-20">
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

            {/* RIGHT COLUMN (3 cols): Target Printer Selector & Real Multi-Channel Print Execution */}
            <div className="lg:col-span-3 space-y-5">
              {/* Target Printer Card */}
              <section className="p-4 rounded-xl bg-[#1e293b]/80 border border-slate-800 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-100">
                    {t.selectedPrinterTitle}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('printers')}
                    className="text-xs text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                  >
                    {t.changePrinterBtn}
                  </button>
                </div>

                <select
                  value={activePrinter.id}
                  onChange={(e) => {
                    const found = printers.find((p) => p.id === e.target.value);
                    if (found) handleSelectPrinter(found);
                  }}
                  className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100 font-medium"
                >
                  {printers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.ipAddress})
                    </option>
                  ))}
                </select>

                <div className="p-3 rounded-lg bg-[#0f172a] border border-slate-800 space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-100">
                    {activePrinter.name}
                  </div>
                  <div className="font-mono tabular-nums text-slate-400">
                    IP: {activePrinter.ipAddress} · ID: {activePrinter.hostname}
                  </div>
                  <div
                    className={`font-medium ${
                      activePrinter.isColor ? 'text-cyan-400' : 'text-amber-300'
                    }`}
                  >
                    {activePrinter.isColor
                      ? t.colorPrinterBadge
                      : t.monochromeNotice}
                  </div>
                </div>

                {activePrinter.ipAddress && (
                  <a
                    href={`http://${activePrinter.ipAddress}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t.openPrinterPortalBtn}</span>
                  </a>
                )}
              </section>

              {/* Multi-Channel Print Execution Card */}
              <section className="p-4 rounded-xl bg-[#1e293b]/80 border border-slate-800 space-y-3">
                <h2 className="text-sm font-bold text-slate-100">
                  {t.quickActionsTitle}
                </h2>

                {/* Primary Instant Print Button */}
                <button
                  type="button"
                  disabled={!imposedResult || isProcessing}
                  onClick={() => handleNativePrint()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-bold shadow-lg transition-all cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>{t.printNowBtn}</span>
                </button>

                {/* Manual Duplex 2-Step Wizard (When Manual Duplex is active) */}
                {settings.duplexMode === 'manual-duplex' && imposedResult && (
                  <div className="p-3.5 rounded-xl bg-[#0f172a] border border-cyan-500/40 space-y-2.5">
                    <div className="text-xs font-bold text-cyan-300">
                      {t.manualDuplexTitle}
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {t.manualInstruction}
                    </p>
                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        disabled={!imposedResult.oddPagesPdfBytes}
                        onClick={() =>
                          handleNativePrint(
                            imposedResult.oddPagesPdfBytes,
                            ' - Odd Pages (Step 1)'
                          )
                        }
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <span>{t.printStep1Btn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!imposedResult.evenReversedPdfBytes}
                        onClick={() =>
                          handleNativePrint(
                            imposedResult.evenReversedPdfBytes,
                            ' - Even Reversed (Step 2)'
                          )
                        }
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-300 text-xs font-semibold cursor-pointer"
                      >
                        <span>{t.printStep2Btn}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Direct LAN TCP 9100 Print Button */}
                <button
                  type="button"
                  disabled={!imposedResult || isProcessing}
                  onClick={handleDirectLanPrint}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#0f172a] hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{t.directLanPrintBtn}</span>
                </button>

                {/* Mobile Direct Share / Print Service Button */}
                <button
                  type="button"
                  disabled={!imposedResult || isProcessing}
                  onClick={handleMobileSharePrint}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#0f172a] hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t.mobileSharePrintBtn}</span>
                </button>

                {/* Save Print-Ready Imposed PDF Button */}
                <button
                  type="button"
                  disabled={!imposedResult || isProcessing}
                  onClick={handleSaveImposedPdf}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.savePdfBtn}</span>
                </button>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around bg-[#0b1120]/95 backdrop-blur-md border-t border-slate-800 py-2 px-3">
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className={`flex flex-col items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
            activeTab === 'studio' ? 'text-emerald-400' : 'text-slate-400'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
          <span>{t.navStudio}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('printers')}
          className={`flex flex-col items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
            activeTab === 'printers' ? 'text-emerald-400' : 'text-slate-400'
          }`}
        >
          <Printer className="w-4 h-4" />
          <span>{t.navPrinters}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`flex flex-col items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
            activeTab === 'logs' ? 'text-emerald-400' : 'text-slate-400'
          }`}
        >
          <History className="w-4 h-4" />
          <span>{t.navLogs}</span>
        </button>
      </nav>

      {/* iOS Safari Guided Install Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#1e293b] border border-slate-700 p-6 shadow-2xl">
            <h3 className="text-base font-bold text-white">
              {lang === 'ar'
                ? 'تثبيت Print Amir على آيفون / آيباد'
                : 'Install Print Amir on iPhone / iPad'}
            </h3>
            <p className="mt-3 text-xs text-slate-300 leading-relaxed">
              {lang === 'ar' ? (
                <>
                  1. اضغط على زر <strong>المشاركة (Share)</strong> في متصفح سفاري.
                  <br />
                  2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                </>
              ) : (
                <>
                  1. Tap the <strong>Share</strong> button in Safari toolbar.
                  <br />
                  2. Tap <strong>Add to Home Screen</strong>.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {t.cancelBtn}
            </button>
          </div>
        </div>
      )}

      {/* Clean Minimal Attribution Footer */}
      <footer className="py-4 px-6 border-t border-slate-800/80 text-center text-xs text-slate-400">
        {t.footerAttribution}
      </footer>
    </div>
  );
}
