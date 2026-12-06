import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { pdfjsLib } from '../services/impositionEngine';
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

  const totalSheets = imposedResult?.totalOutputSheets || 0;
  const safeSheet = Math.max(1, Math.min(totalSheets || 1, currentSheet));

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderSheet() {
      if (!imposedResult || !canvasRef.current) return;
      setIsRenderingCanvas(true);
      try {
        const loadingTask = pdfjsLib.getDocument({
          data: imposedResult.finalPdfBytes.slice(),
        });
        const pdf = await loadingTask.promise;
        if (cancelled) return;

        const targetPageNum = Math.max(1, Math.min(pdf.numPages, safeSheet));
        const page = await pdf.getPage(targetPageNum);
        if (cancelled) return;

        // Calculate base scale so the sheet fits comfortably inside the preview studio
        const unscaledVp = page.getViewport({ scale: 1.0 });
        const maxDisplayW = 540;
        const maxDisplayH = 620;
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

        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;
      } catch {
        // Ignore cancelled render task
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
    ? `${paperInfo.heightMm} × ${paperInfo.widthMm} mm`
    : `${paperInfo.widthMm} × ${paperInfo.heightMm} mm`;

  return (
    <div className="flex flex-col h-full bg-[#0f172a]/90 border border-slate-800/80 rounded-xl overflow-hidden">
      {/* Top Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#1e293b]/70 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-slate-100 whitespace-nowrap">
            {t.previewTitle}
          </h2>
          {imposedResult && (
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {settings.paperSize} · {displayDim} · {imposedResult.impositionSummary}
            </span>
          )}
        </div>

        {/* Zoom Controls */}
        {imposedResult && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              title={t.zoomOut}
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-300 px-2">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              title={t.zoomIn}
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1.0)}
              className="p-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-xs transition-colors cursor-pointer"
              title={t.zoomReset}
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main Canvas Stage */}
      <div className="relative flex-1 min-h-[420px] flex items-center justify-center p-6 overflow-auto bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px]">
        {(isProcessing || isRenderingCanvas) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0b1120]/75 backdrop-blur-xs">
            <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mb-2" />
            <p className="text-sm font-medium text-slate-200">{t.processingPdf}</p>
          </div>
        )}

        {!imposedResult && !isProcessing ? (
          <div className="max-w-md text-center p-8 rounded-xl bg-[#1e293b]/50 border border-slate-800">
            <div className="flex items-center justify-center gap-3 mb-4 text-emerald-400">
              <FileText className="w-7 h-7" />
              <ImageIcon className="w-7 h-7 text-cyan-400" />
              <FileSpreadsheet className="w-7 h-7 text-emerald-400" />
            </div>
            <h3 className="text-base font-semibold text-slate-100 mb-2">
              {t.noDocumentLoaded}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed mb-6">
              {t.noDocumentSub}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={onTriggerUpload}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>{t.browseFiles}</span>
              </button>
              <button
                type="button"
                onClick={onLoadSample}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-4 h-4" />
                <span>{t.loadSampleDoc}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="relative flex items-center justify-center">
            <div className="relative shadow-2xl ring-1 ring-slate-700/80 bg-white transition-transform duration-150">
              <canvas ref={canvasRef} className="block" />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sheet Navigation & Metrics Bar */}
      {imposedResult && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#1e293b]/70 border-t border-slate-800">
          <div className="flex items-center gap-4 text-xs text-slate-300 font-mono tabular-nums">
            <span>
              {t.sourcePages} <strong className="text-white">{imposedResult.totalSourcePages}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.physicalSheets}{' '}
              <strong className="text-emerald-400">{imposedResult.physicalSheetCount}</strong>
            </span>
            {settings.layoutMode === 'booklet' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-cyan-300">
                  {safeSheet % 2 === 1
                    ? lang === 'ar'
                      ? 'الوجه الأمامي للورقة'
                      : 'Front Side'
                    : lang === 'ar'
                    ? 'الوجه الخلفي للورقة'
                    : 'Back Side'}
                </span>
              </>
            )}
            {settings.layoutMode === 'poster' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-cyan-300">
                  {['Top-Left (1/4)', 'Top-Right (2/4)', 'Bottom-Left (3/4)', 'Bottom-Right (4/4)'][
                    (safeSheet - 1) % 4
                  ]}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeSheet <= 1}
              onClick={() => onSheetChange(safeSheet - 1)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition-colors cursor-pointer"
            >
              {lang === 'ar' ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-200 px-2 whitespace-nowrap">
              {t.sheetOf} <strong>{safeSheet}</strong> {t.of} <strong>{totalSheets}</strong>
            </span>
            <button
              type="button"
              disabled={safeSheet >= totalSheets}
              onClick={() => onSheetChange(safeSheet + 1)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition-colors cursor-pointer"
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
