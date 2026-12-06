import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Maximize2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { openPdfDocument } from '../services/impositionEngine';
import { ImposedOutputResult, Language, PAPER_DIMENSIONS, PrintSettings } from '../types/print';
import { translations } from '../i18n/translations';

interface SheetPreviewCanvasProps {
  lang: Language;
  imposedResult: ImposedOutputResult | null;
  settings: PrintSettings;
  isProcessing: boolean;
  currentSheet: number;
  onSheetChange: (sheet: number) => void;
  onLoadSample: () => void;
  onTriggerUpload: () => void;
}

export const SheetPreviewCanvas: React.FC<SheetPreviewCanvasProps> = ({
  lang,
  imposedResult,
  settings,
  isProcessing,
  currentSheet,
  onSheetChange,
  onLoadSample,
  onTriggerUpload,
}) => {
  const t = translations[lang];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState<number>(1.0);
  const [isRenderingCanvas, setIsRenderingCanvas] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const totalSheets = imposedResult?.totalOutputSheets || 0;
  const safeSheet = Math.max(1, Math.min(totalSheets || 1, currentSheet));

  const cachedDocRef = useRef<{ bytes: Uint8Array; pdf: Awaited<ReturnType<typeof openPdfDocument>> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderSheet() {
      if (!imposedResult || !canvasRef.current) {
        setIsRenderingCanvas(false);
        return;
      }
      setPreviewError(null);
      setIsRenderingCanvas(true);
      try {
        let pdf =
          cachedDocRef.current && cachedDocRef.current.bytes === imposedResult.finalPdfBytes
            ? cachedDocRef.current.pdf
            : null;

        if (!pdf) {
          pdf = await Promise.race([
            openPdfDocument(imposedResult.finalPdfBytes),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Preview render timeout')), 15000)
            ),
          ]);
          if (cancelled) return;
          cachedDocRef.current = { bytes: imposedResult.finalPdfBytes, pdf };
        }

        const targetPageNum = Math.max(1, Math.min(pdf.numPages, safeSheet));
        const page = await pdf.getPage(targetPageNum);
        if (cancelled) return;

        const unscaledVp = page.getViewport({ scale: 1.0 });
        const maxDisplayW = 500;
        const maxDisplayH = 560;
        const fitScale = Math.min(
          maxDisplayW / unscaledVp.width,
          maxDisplayH / unscaledVp.height
        );
        const devicePixelRatio = window.devicePixelRatio || 1;
        const finalScale = fitScale * zoom * Math.min(2, devicePixelRatio);

        const viewport = page.getViewport({ scale: finalScale });
        const canvas = canvasRef.current;
        if (!canvas) return;

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${Math.round(unscaledVp.width * fitScale * zoom)}px`;
        canvas.style.height = `${Math.round(unscaledVp.height * fitScale * zoom)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas context unavailable');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;
      } catch (err) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name;
        if (name !== 'RenderingCancelledException') {
          setPreviewError(err instanceof Error ? err.message : 'Preview error');
        }
      } finally {
        if (!cancelled) {
          setIsRenderingCanvas(false);
        }
      }
    }

    renderSheet();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [imposedResult, safeSheet, zoom]);

  const paperInfo = PAPER_DIMENSIONS[settings.paperSize];
  const displayDim = imposedResult?.isLandscape
    ? `${paperInfo.heightMm}×${paperInfo.widthMm} mm`
    : `${paperInfo.widthMm}×${paperInfo.heightMm} mm`;

  return (
    <div className="flex flex-col h-full rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Minimal Top Bar */}
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-[#1e293b]/70 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span className="font-bold text-slate-900 dark:text-white">{settings.paperSize}</span>
          <span aria-hidden="true">·</span>
          <span>{displayDim}</span>
          {imposedResult && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {imposedResult.impositionSummary}
              </span>
            </>
          )}
        </div>

        {imposedResult && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 px-1.5">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1.0)}
              className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="Reset zoom"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Live Paper Stage */}
      <div className="relative flex-1 min-h-[380px] sm:min-h-[480px] flex items-center justify-center p-4 sm:p-6 overflow-auto bg-slate-100/80 dark:bg-[#0b1120] [background-image:radial-gradient(rgba(148,163,184,0.25)_1px,transparent_1px)] [background-size:16px_16px]">
        {(isProcessing || isRenderingCanvas) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/75 dark:bg-[#0b1120]/75 backdrop-blur-xs">
            <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mb-2" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t.processing}
            </p>
          </div>
        )}

        {!imposedResult && !isProcessing ? (
          <div className="max-w-xs text-center p-6 rounded-2xl bg-white dark:bg-[#1e293b]/80 border border-slate-200 dark:border-slate-700 shadow-sm">
            <Upload className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
              {t.noFileTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mb-5">
              {t.noFileHint}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onTriggerUpload}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>{t.btnUpload}</span>
              </button>
              <button
                type="button"
                onClick={onLoadSample}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-cyan-300 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-4 h-4" />
                <span>{t.btnSample}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="relative shadow-xl ring-1 ring-slate-300 dark:ring-slate-700 bg-white">
            <canvas ref={canvasRef} className="block" />
            {previewError && !isRenderingCanvas && !isProcessing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 bg-white/95 dark:bg-[#0f172a]/95 text-center">
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  {previewError}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Sheet Navigation */}
      {imposedResult && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 dark:bg-[#1e293b]/70 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <strong className="text-emerald-600 dark:text-emerald-400">
              {imposedResult.physicalSheetCount}
            </strong>{' '}
            {t.sheetsCount}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeSheet <= 1}
              onClick={() => onSheetChange(safeSheet - 1)}
              className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {lang === 'ar' ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-800 dark:text-slate-100 px-1.5 whitespace-nowrap">
              {t.sheetLabel} <strong>{safeSheet}</strong> {t.ofLabel}{' '}
              <strong>{totalSheets}</strong>
            </span>
            <button
              type="button"
              disabled={safeSheet >= totalSheets}
              onClick={() => onSheetChange(safeSheet + 1)}
              className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {lang === 'ar' ? (
                <ChevronLeft className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
