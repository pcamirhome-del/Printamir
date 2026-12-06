import { PDFDocument, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';
import {
  ImposedOutputResult,
  NUpPages,
  PAPER_DIMENSIONS,
  PrintSettings,
} from '../types/print';
import { compressCanvasToWebpDataUrl } from './mediaCompressor';

// Bind pdfjs-dist WorkerMessageHandler locally in-memory so PDF preview & processing
// never fail or hang due to Web Worker fetch errors, CORS, CSP, offline SW, or mobile module-worker bugs.
try {
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdfjs-worker-inline';
} catch {
  // Fallback if globalThis is frozen
}

export async function openPdfDocument(pdfBytes: Uint8Array) {
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(),
    verbosity: 0,
  });
  return loadingTask.promise;
}

export { pdfjsLib };

/**
 * Parses custom page range strings like "1-3, 5, 7-9" into 0-based page indices.
 */
export function parsePageRange(
  rangeMode: PrintSettings['pageRangeMode'],
  customRange: string,
  currentPreviewSheet: number,
  totalPages: number
): number[] {
  if (totalPages <= 0) return [];
  if (rangeMode === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  if (rangeMode === 'current') {
    const idx = Math.max(0, Math.min(totalPages - 1, currentPreviewSheet - 1));
    return [idx];
  }

  const indices: number[] = [];
  const parts = customRange
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (!isNaN(start) && !isNaN(end)) {
        const lo = Math.max(1, Math.min(start, end));
        const hi = Math.min(totalPages, Math.max(start, end));
        for (let p = lo; p <= hi; p++) {
          indices.push(p - 1);
        }
      }
    } else {
      const num = parseInt(part, 10);
      if (!isNaN(num) && num >= 1 && num <= totalPages) {
        indices.push(num - 1);
      }
    }
  }

  return indices.length > 0
    ? indices
    : Array.from({ length: totalPages }, (_, i) => i);
}

function getNUpGrid(nUp: NUpPages, isLandscape: boolean): { cols: number; rows: number } {
  switch (nUp) {
    case 1:
      return { cols: 1, rows: 1 };
    case 2:
      return isLandscape ? { cols: 2, rows: 1 } : { cols: 1, rows: 2 };
    case 4:
      return { cols: 2, rows: 2 };
    case 6:
      return isLandscape ? { cols: 3, rows: 2 } : { cols: 2, rows: 3 };
    case 8:
      return isLandscape ? { cols: 4, rows: 2 } : { cols: 2, rows: 4 };
    case 9:
      return { cols: 3, rows: 3 };
    case 16:
      return { cols: 4, rows: 4 };
    default:
      return { cols: 1, rows: 1 };
  }
}

/**
 * Computes true saddle-stitch booklet page pairs.
 * Pads total pages to a multiple of 4 (`null` represents an intentional blank padding page).
 * Returns an array of sheets (Front side pair [leftPage, rightPage], Back side pair [leftPage, rightPage]).
 */
export function computeBookletSpreads(
  pageIndices: number[],
  direction: 'rtl' | 'ltr'
): Array<{ left: number | null; right: number | null; side: 'front' | 'back'; sheetNum: number }> {
  const total = pageIndices.length;
  const paddedCount = Math.max(4, Math.ceil(total / 4) * 4);
  const padded: Array<number | null> = Array.from({ length: paddedCount }, (_, i) =>
    i < total ? pageIndices[i] : null
  );

  const spreads: Array<{
    left: number | null;
    right: number | null;
    side: 'front' | 'back';
    sheetNum: number;
  }> = [];

  const numPhysicalSheets = paddedCount / 4;

  for (let s = 0; s < numPhysicalSheets; s++) {
    const first = padded[s * 2]; // e.g., index 0 (Page 1)
    const last = padded[paddedCount - 1 - s * 2]; // e.g., index 3 (Page 4)
    const second = padded[s * 2 + 1]; // e.g., index 1 (Page 2)
    const secondLast = padded[paddedCount - 2 - s * 2]; // e.g., index 2 (Page 3)

    if (direction === 'ltr') {
      // English LTR: Sheet 1 Front = [4, 1], Sheet 1 Back = [2, 3]
      spreads.push({
        left: last,
        right: first,
        side: 'front',
        sheetNum: s + 1,
      });
      spreads.push({
        left: second,
        right: secondLast,
        side: 'back',
        sheetNum: s + 1,
      });
    } else {
      // Arabic RTL (opens from right): Sheet 1 Front = [1, 4], Sheet 1 Back = [3, 2]
      spreads.push({
        left: first,
        right: last,
        side: 'front',
        sheetNum: s + 1,
      });
      spreads.push({
        left: secondLast,
        right: second,
        side: 'back',
        sheetNum: s + 1,
      });
    }
  }

  return spreads;
}

/**
 * Applies true Grayscale luminance conversion (0.299R + 0.587G + 0.114B)
 * and/or DPI rasterization (Draft ~100 DPI with slight toner-save brightness lift,
 * Standard ~180 DPI, High 300 DPI) when needed.
 */
async function postProcessPdfColorAndQuality(
  pdfBytes: Uint8Array,
  settings: PrintSettings
): Promise<Uint8Array> {
  // If Full Color + High (300 DPI vector), preserve pristine vector output directly
  if (settings.colorMode === 'color' && settings.quality === 'high') {
    return pdfBytes;
  }

  const targetDpi =
    settings.quality === 'draft' ? 100 : settings.quality === 'standard' ? 180 : 260;
  const scale = targetDpi / 72;

  const pdfDoc = await openPdfDocument(pdfBytes);
  const outDoc = await PDFDocument.create();

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1.0 });
    const renderViewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport: renderViewport,
      canvas,
    }).promise;

    if (settings.colorMode === 'grayscale' || settings.quality === 'draft') {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      const isGray = settings.colorMode === 'grayscale';
      const isDraft = settings.quality === 'draft';

      for (let i = 0; i < data.length; i += 4) {
        let r = data[i];
        let g = data[i + 1];
        let b = data[i + 2];

        if (isGray) {
          const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
          r = lum;
          g = lum;
          b = lum;
        }

        if (isDraft) {
          // Slight brightness lift to save toner/ink (~12% toner economy)
          r = Math.min(255, Math.round(r + (255 - r) * 0.14));
          g = Math.min(255, Math.round(g + (255 - g) * 0.14));
          b = Math.min(255, Math.round(b + (255 - b) * 0.14));
        }

        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const jpegQuality =
      settings.quality === 'draft' ? 0.68 : settings.quality === 'standard' ? 0.84 : 0.94;

    const jpgBytes = await new Promise<Uint8Array>((resolve, reject) => {
      canvas.toBlob(
        async (blob) => {
          if (!blob) {
            reject(new Error('Failed to encode processed page'));
            return;
          }
          resolve(new Uint8Array(await blob.arrayBuffer()));
        },
        'image/jpeg',
        jpegQuality
      );
    });

    const embeddedJpg = await outDoc.embedJpg(jpgBytes);
    const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(embeddedJpg, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
  }

  return outDoc.save();
}

/**
 * Generates the final imposed PDF with:
 * - Exact ISO/ANSI paper dimensions
 * - Standard / N-Up (1, 2, 4, 6, 8, 9, 16) with RTL/LTR reading direction and optional borders
 * - Foldable Booklet (RTL Arabic & LTR English true saddle-stitch imposition with dashed fold line)
 * - 4-Sheet Poster (2x2 tiling with optional 5mm glue overlap and cut/alignment marks)
 * - Copies & Collation (Collated vs Uncollated)
 * - Double-Sided Short-Edge back-side rotation (180 deg) when applicable
 * - Manual Duplex split PDFs (Step 1 Odd Pages, Step 2 Even Pages in reverse order)
 */
export async function generateImposedPdf(
  sourcePdfBytes: Uint8Array,
  settings: PrintSettings,
  currentPreviewSheet = 1
): Promise<ImposedOutputResult> {
  const srcDoc = await PDFDocument.load(sourcePdfBytes, { ignoreEncryption: true });
  const totalSourcePages = srcDoc.getPageCount();

  const selectedIndices = parsePageRange(
    settings.pageRangeMode,
    settings.customPageRange,
    currentPreviewSheet,
    totalSourcePages
  );

  const paper = PAPER_DIMENSIONS[settings.paperSize];

  // Booklet mode always forces landscape paper so 2 pages sit side-by-side to fold in half
  const firstSrcPage = srcDoc.getPage(selectedIndices[0] ?? 0);
  const srcIsLandscape = firstSrcPage.getWidth() > firstSrcPage.getHeight();

  const isLandscape =
    settings.layoutMode === 'booklet'
      ? true
      : settings.orientation === 'landscape'
      ? true
      : settings.orientation === 'portrait'
      ? false
      : settings.layoutMode === 'nup' && (settings.nUpPages === 2 || settings.nUpPages === 6 || settings.nUpPages === 8)
      ? true
      : srcIsLandscape;

  const sheetW = isLandscape ? paper.heightPt : paper.widthPt;
  const sheetH = isLandscape ? paper.widthPt : paper.heightPt;

  const baseImposedDoc = await PDFDocument.create();
  let impositionSummary = '';

  if (settings.layoutMode === 'booklet') {
    const spreads = computeBookletSpreads(selectedIndices, settings.bookletDirection);
    const uniqueIndices = Array.from(
      new Set(spreads.flatMap((s) => [s.left, s.right]).filter((x): x is number => x !== null))
    );
    const embeddedMap = new Map<number, Awaited<ReturnType<typeof baseImposedDoc.embedPage>>>();
    for (const idx of uniqueIndices) {
      const emb = await baseImposedDoc.embedPage(srcDoc.getPage(idx));
      embeddedMap.set(idx, emb);
    }

    const halfW = sheetW / 2;
    const margin = 16;

    for (const spread of spreads) {
      const page = baseImposedDoc.addPage([sheetW, sheetH]);

      // Draw Left Half
      if (spread.left !== null) {
        const emb = embeddedMap.get(spread.left)!;
        const availW = halfW - margin * 1.5;
        const availH = sheetH - margin * 2;
        const scale = Math.min(availW / emb.width, availH / emb.height);
        const drawW = emb.width * scale;
        const drawH = emb.height * scale;
        const x = margin + (availW - drawW) / 2;
        const y = (sheetH - drawH) / 2;
        page.drawPage(emb, { x, y, width: drawW, height: drawH });
      }

      // Draw Right Half
      if (spread.right !== null) {
        const emb = embeddedMap.get(spread.right)!;
        const availW = halfW - margin * 1.5;
        const availH = sheetH - margin * 2;
        const scale = Math.min(availW / emb.width, availH / emb.height);
        const drawW = emb.width * scale;
        const drawH = emb.height * scale;
        const x = halfW + margin * 0.5 + (availW - drawW) / 2;
        const y = (sheetH - drawH) / 2;
        page.drawPage(emb, { x, y, width: drawW, height: drawH });
      }

      // Draw subtle center saddle-stitch fold guide line
      const dashLen = 8;
      const gapLen = 6;
      for (let y = 14; y < sheetH - 14; y += dashLen + gapLen) {
        page.drawLine({
          start: { x: halfW, y },
          end: { x: halfW, y: Math.min(sheetH - 14, y + dashLen) },
          thickness: 0.75,
          color: rgb(0.58, 0.64, 0.72),
        });
      }
    }

    impositionSummary = `Booklet (${settings.bookletDirection.toUpperCase()}) • ${spreads.length} Sides (${spreads.length / 2} Folded Sheets)`;
  } else if (settings.layoutMode === 'poster') {
    // 2x2 Poster Tiling across 4 sheets (Top-Left, Top-Right, Bottom-Left, Bottom-Right)
    const targetIdx = Math.max(
      0,
      Math.min(totalSourcePages - 1, (settings.posterTargetPage || 1) - 1)
    );
    const srcPage = srcDoc.getPage(targetIdx);
    const emb = await baseImposedDoc.embedPage(srcPage);

    const overlapPt = (settings.posterOverlapMm || 0) * (72 / 25.4);
    const marginPt = settings.posterCutMarks ? 22 : 12;
    const printableW = sheetW - marginPt * 2;
    const printableH = sheetH - marginPt * 2;

    // Total assembled poster area is 2 * printableW - overlapPt by 2 * printableH - overlapPt
    const totalPosterW = printableW * 2 - overlapPt;
    const totalPosterH = printableH * 2 - overlapPt;

    const scale = Math.min(totalPosterW / emb.width, totalPosterH / emb.height);
    const scaledW = emb.width * scale;
    const scaledH = emb.height * scale;

    const offsetXInPoster = (totalPosterW - scaledW) / 2;
    const offsetYInPoster = (totalPosterH - scaledH) / 2;

    const tiles: Array<{ label: string; col: number; rowFromTop: number }> = [
      { label: 'Top-Left (1/4)', col: 0, rowFromTop: 0 },
      { label: 'Top-Right (2/4)', col: 1, rowFromTop: 0 },
      { label: 'Bottom-Left (3/4)', col: 0, rowFromTop: 1 },
      { label: 'Bottom-Right (4/4)', col: 1, rowFromTop: 1 },
    ];

    for (const tile of tiles) {
      const page = baseImposedDoc.addPage([sheetW, sheetH]);

      // Calculate tile origin in the assembled poster coordinate system (bottom-up for PDF)
      const tileOriginX = tile.col * (printableW - overlapPt);
      const tileOriginY = (1 - tile.rowFromTop) * (printableH - overlapPt);

      const drawX = marginPt + offsetXInPoster - tileOriginX;
      const drawY = marginPt + offsetYInPoster - tileOriginY;

      page.drawPage(emb, {
        x: drawX,
        y: drawY,
        width: scaledW,
        height: scaledH,
      });

      // Mask outer margins cleanly so crop marks sit outside the tile area
      const maskColor = rgb(1, 1, 1);
      // Left margin mask
      page.drawRectangle({ x: 0, y: 0, width: marginPt, height: sheetH, color: maskColor });
      // Right margin mask
      page.drawRectangle({
        x: sheetW - marginPt,
        y: 0,
        width: marginPt,
        height: sheetH,
        color: maskColor,
      });
      // Bottom margin mask
      page.drawRectangle({ x: 0, y: 0, width: sheetW, height: marginPt, color: maskColor });
      // Top margin mask
      page.drawRectangle({
        x: 0,
        y: sheetH - marginPt,
        width: sheetW,
        height: marginPt,
        color: maskColor,
      });

      if (settings.posterCutMarks) {
        const markColor = rgb(0.2, 0.25, 0.33);
        const m = marginPt;
        const len = 14;
        // Bottom-left crop mark
        page.drawLine({ start: { x: m - len, y: m }, end: { x: m - 2, y: m }, thickness: 0.8, color: markColor });
        page.drawLine({ start: { x: m, y: m - len }, end: { x: m, y: m - 2 }, thickness: 0.8, color: markColor });
        // Bottom-right crop mark
        page.drawLine({ start: { x: sheetW - m + 2, y: m }, end: { x: sheetW - m + len, y: m }, thickness: 0.8, color: markColor });
        page.drawLine({ start: { x: sheetW - m, y: m - len }, end: { x: sheetW - m, y: m - 2 }, thickness: 0.8, color: markColor });
        // Top-left crop mark
        page.drawLine({ start: { x: m - len, y: sheetH - m }, end: { x: m - 2, y: sheetH - m }, thickness: 0.8, color: markColor });
        page.drawLine({ start: { x: m, y: sheetH - m + 2 }, end: { x: m, y: sheetH - m + len }, thickness: 0.8, color: markColor });
        // Top-right crop mark
        page.drawLine({ start: { x: sheetW - m + 2, y: sheetH - m }, end: { x: sheetW - m + len, y: sheetH - m }, thickness: 0.8, color: markColor });
        page.drawLine({ start: { x: sheetW - m, y: sheetH - m + 2 }, end: { x: sheetW - m, y: sheetH - m + len }, thickness: 0.8, color: markColor });

        // Subtle dashed border around printable tile frame
        page.drawRectangle({
          x: m,
          y: m,
          width: printableW,
          height: printableH,
          borderColor: rgb(0.75, 0.8, 0.86),
          borderWidth: 0.5,
        });
      }
    }

    impositionSummary = `2×2 Poster (4 Sheets) • Page ${targetIdx + 1}`;
  } else if (settings.layoutMode === 'repeat') {
    // Same-Page Repeat / Split: 1x (full), 2x (halves), 4x (2x2 grid) of EACH selected page
    const repeatCount = settings.repeatCount || 1;
    const cols = repeatCount === 4 ? 2 : repeatCount === 2 ? (isLandscape ? 2 : 1) : 1;
    const rows = repeatCount === 4 ? 2 : repeatCount === 2 ? (isLandscape ? 1 : 2) : 1;

    const safeMargin = settings.autoFitMargins ? 17 : 4; // 6mm safe printable margin (~17pt)
    const cellGap = repeatCount === 1 ? 0 : 12;

    const totalAvailW = sheetW - safeMargin * 2 - cellGap * (cols - 1);
    const totalAvailH = sheetH - safeMargin * 2 - cellGap * (rows - 1);
    const cellW = totalAvailW / cols;
    const cellH = totalAvailH / rows;

    const uniqueIndices = Array.from(new Set(selectedIndices));
    const embeddedMap = new Map<number, Awaited<ReturnType<typeof baseImposedDoc.embedPage>>>();
    for (const idx of uniqueIndices) {
      const emb = await baseImposedDoc.embedPage(srcDoc.getPage(idx));
      embeddedMap.set(idx, emb);
    }

    for (const srcIdx of selectedIndices) {
      const page = baseImposedDoc.addPage([sheetW, sheetH]);
      const emb = embeddedMap.get(srcIdx)!;

      for (let slotIdx = 0; slotIdx < repeatCount; slotIdx++) {
        const rowFromTop = Math.floor(slotIdx / cols);
        const colInRow = slotIdx % cols;

        const cellX = safeMargin + colInRow * (cellW + cellGap);
        const cellY = sheetH - safeMargin - (rowFromTop + 1) * cellH - rowFromTop * cellGap;

        const scale = Math.min(cellW / emb.width, cellH / emb.height);
        const drawW = emb.width * scale;
        const drawH = emb.height * scale;

        const drawX = cellX + (cellW - drawW) / 2;
        const drawY = cellY + (cellH - drawH) / 2;

        page.drawPage(emb, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });
      }

      // Optional subtle cut guide lines between repeated copies
      if (settings.repeatCutMarks && repeatCount > 1) {
        const dashLen = 6;
        const gapLen = 5;
        const lineColor = rgb(0.65, 0.72, 0.8);

        if (cols === 2) {
          const midX = sheetW / 2;
          for (let y = 10; y < sheetH - 10; y += dashLen + gapLen) {
            page.drawLine({
              start: { x: midX, y },
              end: { x: midX, y: Math.min(sheetH - 10, y + dashLen) },
              thickness: 0.65,
              color: lineColor,
            });
          }
        }
        if (rows === 2) {
          const midY = sheetH / 2;
          for (let x = 10; x < sheetW - 10; x += dashLen + gapLen) {
            page.drawLine({
              start: { x, y: midY },
              end: { x: Math.min(sheetW - 10, x + dashLen), y: midY },
              thickness: 0.65,
              color: lineColor,
            });
          }
        }
      }
    }

    impositionSummary = `${repeatCount}× Repeat (${cols}×${rows})`;
  } else if (settings.layoutMode === 'idcard') {
    // ID Card Mode: 2 pages (Page 1 = Front, Page 2 = Back) centered identically on 1 physical duplex sheet
    const cardMargin = settings.autoFitMargins ? 17 : 8;
    const availW = sheetW - cardMargin * 2;
    const availH = sheetH - cardMargin * 2;

    for (let pIdx = 0; pIdx < 2; pIdx++) {
      const page = baseImposedDoc.addPage([sheetW, sheetH]);
      if (pIdx < totalSourcePages) {
        const emb = await baseImposedDoc.embedPage(srcDoc.getPage(pIdx));
        const scale = Math.min(1, availW / emb.width, availH / emb.height);
        const drawW = emb.width * scale;
        const drawH = emb.height * scale;
        const drawX = (sheetW - drawW) / 2;
        const drawY = (sheetH - drawH) / 2;
        page.drawPage(emb, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });
      }
    }

    impositionSummary = 'ID Card (Front + Back · 1 Duplex Sheet)';
  } else {
    // Standard / N-Up Imposition (1, 2, 4, 6, 8, 9, 16)
    const { cols, rows } = getNUpGrid(settings.nUpPages, isLandscape);
    const cellsPerSheet = cols * rows;
    const outerMargin = settings.autoFitMargins
      ? 17 // 6mm safe printable margin
      : settings.nUpPages === 1
      ? 0
      : 12;
    const cellGap = settings.nUpPages === 1 ? 0 : 10;

    const totalAvailW = sheetW - outerMargin * 2 - cellGap * (cols - 1);
    const totalAvailH = sheetH - outerMargin * 2 - cellGap * (rows - 1);
    const cellW = totalAvailW / cols;
    const cellH = totalAvailH / rows;

    const uniqueIndices = Array.from(new Set(selectedIndices));
    const embeddedMap = new Map<number, Awaited<ReturnType<typeof baseImposedDoc.embedPage>>>();
    for (const idx of uniqueIndices) {
      const emb = await baseImposedDoc.embedPage(srcDoc.getPage(idx));
      embeddedMap.set(idx, emb);
    }

    for (let i = 0; i < selectedIndices.length; i += cellsPerSheet) {
      const chunk = selectedIndices.slice(i, i + cellsPerSheet);
      const page = baseImposedDoc.addPage([sheetW, sheetH]);

      chunk.forEach((srcIdx, slotIdx) => {
        const rowFromTop = Math.floor(slotIdx / cols);
        const colInRow = slotIdx % cols;
        const effectiveCol =
          settings.readingDirection === 'rtl' ? cols - 1 - colInRow : colInRow;

        const cellX = outerMargin + effectiveCol * (cellW + cellGap);
        const cellY = sheetH - outerMargin - (rowFromTop + 1) * cellH - rowFromTop * cellGap;

        const emb = embeddedMap.get(srcIdx)!;
        const scale = Math.min(cellW / emb.width, cellH / emb.height);
        const drawW = emb.width * scale;
        const drawH = emb.height * scale;

        const drawX = cellX + (cellW - drawW) / 2;
        const drawY = cellY + (cellH - drawH) / 2;

        page.drawPage(emb, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });

        if (settings.nUpBorders && settings.nUpPages > 1) {
          page.drawRectangle({
            x: drawX,
            y: drawY,
            width: drawW,
            height: drawH,
            borderColor: rgb(0.62, 0.68, 0.76),
            borderWidth: 0.75,
          });
        }
      });
    }

    impositionSummary = `${settings.nUpPages}-Up (${cols}×${rows}) • ${settings.readingDirection.toUpperCase()}`;
  }

  // Apply Color Mode (Grayscale Luminance) & Quality DPI level
  const baseBytes = await baseImposedDoc.save();
  const processedBaseBytes = await postProcessPdfColorAndQuality(baseBytes, settings);

  // Apply Copies & Collation (1 to 99 copies, Collated [1,2,3, 1,2,3] vs Uncollated [1,1, 2,2, 3,3])
  const copies = Math.max(1, Math.min(99, settings.copies || 1));
  const processedDoc = await PDFDocument.load(processedBaseBytes);
  const singleCopySheetCount = processedDoc.getPageCount();

  const finalDoc = await PDFDocument.create();
  const copyOrder: number[] = [];

  if (copies === 1) {
    for (let p = 0; p < singleCopySheetCount; p++) copyOrder.push(p);
  } else if (settings.collate) {
    // Collated: [0, 1, 2, 0, 1, 2]
    for (let c = 0; c < copies; c++) {
      for (let p = 0; p < singleCopySheetCount; p++) {
        copyOrder.push(p);
      }
    }
  } else {
    // Uncollated: [0, 0, 1, 1, 2, 2]
    for (let p = 0; p < singleCopySheetCount; p++) {
      for (let c = 0; c < copies; c++) {
        copyOrder.push(p);
      }
    }
  }

  const copiedPages = await finalDoc.copyPages(processedDoc, copyOrder);
  copiedPages.forEach((p) => {
    finalDoc.addPage(p);
  });

  const finalPdfBytes = await finalDoc.save();
  const totalOutputSheets = finalDoc.getPageCount();

  // If Manual Duplex Wizard is selected, build Odd Pages PDF and Even Pages (Reversed) PDF
  let oddPagesPdfBytes: Uint8Array | undefined;
  let evenReversedPdfBytes: Uint8Array | undefined;

  if (settings.duplexMode === 'manual-duplex') {
    const oddDoc = await PDFDocument.create();
    const evenDoc = await PDFDocument.create();

    const oddIndices: number[] = [];
    const evenIndices: number[] = [];

    for (let i = 0; i < totalOutputSheets; i++) {
      if (i % 2 === 0) {
        oddIndices.push(i); // 1st, 3rd, 5th...
      } else {
        evenIndices.push(i); // 2nd, 4th, 6th...
      }
    }

    // If totalOutputSheets is odd, pad Even Pages with a blank sheet so the stack aligns 1-to-1 when flipped
    const evenReversedIndices = [...evenIndices].reverse();

    if (oddIndices.length > 0) {
      const oddCopied = await oddDoc.copyPages(finalDoc, oddIndices);
      oddCopied.forEach((p) => oddDoc.addPage(p));
      oddPagesPdfBytes = await oddDoc.save();
    }

    if (totalOutputSheets % 2 === 1) {
      // First sheet pulled on back pass is blank back of the last odd sheet
      evenDoc.addPage([sheetW, sheetH]);
    }
    if (evenReversedIndices.length > 0) {
      const evenCopied = await evenDoc.copyPages(finalDoc, evenReversedIndices);
      evenCopied.forEach((p) => evenDoc.addPage(p));
    }
    if (evenDoc.getPageCount() > 0) {
      evenReversedPdfBytes = await evenDoc.save();
    }
  }

  const isDuplex = settings.duplexMode !== 'simplex';
  const physicalSheetCount = isDuplex
    ? Math.ceil(totalOutputSheets / 2)
    : totalOutputSheets;

  return {
    finalPdfBytes,
    oddPagesPdfBytes,
    evenReversedPdfBytes,
    totalSourcePages,
    totalOutputSheets,
    physicalSheetCount,
    effectiveWidthPt: sheetW,
    effectiveHeightPt: sheetH,
    isLandscape,
    impositionSummary,
  };
}

/**
 * Generates a lightweight WebP thumbnail Data URL (<= 100KB) of Sheet 1 for storing in IndexedDB print logs.
 */
export async function renderFirstSheetThumbnail(pdfBytes: Uint8Array): Promise<string | undefined> {
  try {
    const pdf = await openPdfDocument(pdfBytes);
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 0.35 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    return compressCanvasToWebpDataUrl(canvas, 100 * 1024);
  } catch {
    return undefined;
  }
}
