import mammoth from 'mammoth';
import { PDFDocument } from 'pdf-lib';
import * as XLSX from 'xlsx';
import {
  PAPER_DIMENSIONS,
  PrintSettings,
  SupportedFileType,
  UploadedFileItem,
} from '../types/print';

export function detectFileType(file: File): SupportedFileType {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    return 'pdf';
  }
  if (
    name.endsWith('.docx') ||
    name.endsWith('.doc') ||
    file.type.includes('wordprocessingml')
  ) {
    return 'word';
  }
  if (
    name.endsWith('.xlsx') ||
    name.endsWith('.xls') ||
    name.endsWith('.csv') ||
    file.type.includes('spreadsheet') ||
    file.type === 'text/csv'
  ) {
    return 'excel';
  }
  return 'image';
}

export async function inspectExcelSheets(file: File): Promise<string[]> {
  try {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    return wb.SheetNames.length > 0 ? wb.SheetNames : ['Sheet1'];
  } catch {
    return ['Sheet1'];
  }
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array> {
  try {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
    });
    if (blob) {
      return new Uint8Array(await blob.arrayBuffer());
    }
  } catch {
    // Fallback to toDataURL below
  }
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function hasJpegMagic(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function hasPngMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

async function decodeImageFileToJpegBytes(file: File): Promise<Uint8Array> {
  const maxDim = 2000;
  let source: CanvasImageSource | null = null;
  let natW = 0;
  let natH = 0;
  let bitmapToClose: ImageBitmap | null = null;

  // 1. Try hardware-accelerated createImageBitmap first (respects mobile EXIF orientation)
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      bitmapToClose = bmp;
      source = bmp;
      natW = bmp.width;
      natH = bmp.height;
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  // 2. Fallback to HTMLImageElement via Blob URL (with timeout), then FileReader Data URL
  if (!source) {
    const loadImgFromSrc = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        const timer = setTimeout(() => reject(new Error('Image decode timeout')), 10000);
        el.onload = () => {
          clearTimeout(timer);
          resolve(el);
        };
        el.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Image decode failed'));
        };
        el.src = src;
      });

    const blobUrl = URL.createObjectURL(file);
    try {
      const img = await loadImgFromSrc(blobUrl);
      source = img;
      natW = img.naturalWidth || 800;
      natH = img.naturalHeight || 600;
    } catch {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('FileReader failed'));
        reader.readAsDataURL(file);
      });
      const img = await loadImgFromSrc(dataUrl);
      source = img;
      natW = img.naturalWidth || 800;
      natH = img.naturalHeight || 600;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  try {
    let w = natW || 800;
    let h = natH || 600;
    if (w > maxDim || h > maxDim) {
      const r = Math.min(maxDim / w, maxDim / h);
      w = Math.max(1, Math.round(w * r));
      h = Math.max(1, Math.round(h * r));
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    return await canvasToJpegBytes(canvas, 0.91);
  } finally {
    if (bitmapToClose && typeof bitmapToClose.close === 'function') {
      try {
        bitmapToClose.close();
      } catch {
        // ignore
      }
    }
  }
}

async function embedImageFileForPdf(
  doc: PDFDocument,
  file: File
): Promise<Awaited<ReturnType<typeof doc.embedJpg>>> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  let embeddedImage: Awaited<ReturnType<typeof doc.embedJpg>> | null = null;

  // Fast direct embed for standard-sized genuine JPEG/PNG files; fallback automatically on CMYK/EXIF/16-bit/WebP/large files
  if (rawBytes.byteLength <= 2_500_000) {
    if (hasJpegMagic(rawBytes)) {
      try {
        embeddedImage = await doc.embedJpg(rawBytes);
      } catch {
        embeddedImage = null;
      }
    } else if (hasPngMagic(rawBytes)) {
      try {
        embeddedImage = await doc.embedPng(rawBytes);
      } catch {
        embeddedImage = null;
      }
    }
  }

  if (!embeddedImage) {
    const jpgBytes = await decodeImageFileToJpegBytes(file);
    embeddedImage = await doc.embedJpg(jpgBytes);
  }
  return embeddedImage;
}

async function convertImageToPdfPage(
  doc: PDFDocument,
  file: File,
  settings: PrintSettings
): Promise<void> {
  const embeddedImage = await embedImageFileForPdf(doc, file);

  const imgW = embeddedImage.width || 800;
  const imgH = embeddedImage.height || 600;
  const paper = PAPER_DIMENSIONS[settings.paperSize];
  const isLandscape =
    settings.orientation === 'landscape' ||
    (settings.orientation === 'auto' && imgW > imgH);

  const pageW = isLandscape ? paper.heightPt : paper.widthPt;
  const pageH = isLandscape ? paper.widthPt : paper.heightPt;

  let drawW = pageW;
  let drawH = pageH;

  if (settings.imageScaleMode === 'fit') {
    const marginMm = settings.autoFitMargins ? 6 : 2;
    const margin = marginMm * (72 / 25.4);
    const availW = pageW - margin * 2;
    const availH = pageH - margin * 2;
    const ratio = Math.min(availW / imgW, availH / imgH);
    drawW = imgW * ratio;
    drawH = imgH * ratio;
  } else if (settings.imageScaleMode === 'fill') {
    const ratio = Math.max(pageW / imgW, pageH / imgH);
    drawW = imgW * ratio;
    drawH = imgH * ratio;
  } else {
    const ptW = imgW * 0.75;
    const ptH = imgH * 0.75;
    const maxRatio = settings.autoFitMargins ? 0.92 : 0.98;
    const clampRatio = Math.min(1, (pageW * maxRatio) / ptW, (pageH * maxRatio) / ptH);
    drawW = ptW * clampRatio;
    drawH = ptH * clampRatio;
  }

  const drawX = (pageW - drawW) / 2;
  const drawY = (pageH - drawH) / 2;

  const page = doc.addPage([pageW, pageH]);
  page.drawImage(embeddedImage, {
    x: drawX,
    y: drawY,
    width: drawW,
    height: drawH,
  });
}

interface ParsedBlock {
  type: 'h1' | 'h2' | 'p' | 'li' | 'table-row';
  text: string;
  cells?: string[];
  rtl: boolean;
}

function parseHtmlToBlocks(html: string): ParsedBlock[] {
  const parser = new DOMParser();
  const dom = parser.parseFromString(html, 'text/html');
  const blocks: ParsedBlock[] = [];

  const walk = (node: Element) => {
    const tag = node.tagName.toLowerCase();
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const text = (node.textContent || '').trim();
      if (text) {
        blocks.push({
          type: tag === 'h1' ? 'h1' : 'h2',
          text,
          rtl: hasArabicChars(text),
        });
      }
      return;
    }
    if (tag === 'tr') {
      const cells = Array.from(node.querySelectorAll('th, td')).map((c) =>
        (c.textContent || '').trim()
      );
      if (cells.some(Boolean)) {
        const joined = cells.join(' ');
        blocks.push({
          type: 'table-row',
          text: joined,
          cells,
          rtl: hasArabicChars(joined),
        });
      }
      return;
    }
    if (tag === 'li') {
      const text = (node.textContent || '').trim();
      if (text) {
        blocks.push({
          type: 'li',
          text: `• ${text}`,
          rtl: hasArabicChars(text),
        });
      }
      return;
    }
    if (tag === 'p') {
      const text = (node.textContent || '').trim();
      if (text) {
        blocks.push({
          type: 'p',
          text,
          rtl: hasArabicChars(text),
        });
      }
      return;
    }
    Array.from(node.children).forEach(walk);
  };

  Array.from(dom.body.children).forEach(walk);

  if (blocks.length === 0) {
    const raw = (dom.body.textContent || '').trim();
    raw.split(/\n+/).forEach((line) => {
      const trimmed = line.trim();
      if (trimmed) {
        blocks.push({
          type: 'p',
          text: trimmed,
          rtl: hasArabicChars(trimmed),
        });
      }
    });
  }
  return blocks;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines.length > 0 ? lines : [''];
}

async function convertWordToPdfPages(
  doc: PDFDocument,
  file: File,
  settings: PrintSettings
): Promise<void> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const blocks = parseHtmlToBlocks(result.value);

  if (blocks.length === 0) {
    blocks.push({
      type: 'p',
      text: file.name,
      rtl: hasArabicChars(file.name),
    });
  }

  const paper = PAPER_DIMENSIONS[settings.paperSize];
  const isLandscape = settings.orientation === 'landscape';
  const pageW = isLandscape ? paper.heightPt : paper.widthPt;
  const pageH = isLandscape ? paper.widthPt : paper.heightPt;

  const scale = 2.4;
  const canvasW = Math.round(pageW * scale);
  const canvasH = Math.round(pageH * scale);
  const marginX = Math.round(44 * scale);
  const marginY = Math.round(48 * scale);
  const contentW = canvasW - marginX * 2;

  const createBlankCanvas = (pageNum: number) => {
    const c = document.createElement('canvas');
    c.width = canvasW;
    c.height = canvasH;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Subtle header & footer
    ctx.fillStyle = '#64748b';
    ctx.font = `400 ${Math.round(9 * scale)}px "Cairo", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.fillText(file.name, marginX, Math.round(26 * scale));

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(marginX, Math.round(34 * scale));
    ctx.lineTo(canvasW - marginX, Math.round(34 * scale));
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillText(`— ${pageNum} —`, canvasW / 2, canvasH - Math.round(20 * scale));
    return { canvas: c, ctx };
  };

  let pageNumber = 1;
  let current = createBlankCanvas(pageNumber);
  let cursorY = marginY + Math.round(12 * scale);

  const flushPage = async () => {
    const jpgBytes = await canvasToJpegBytes(current.canvas, 0.92);
    const embedded = await doc.embedJpg(jpgBytes);
    const p = doc.addPage([pageW, pageH]);
    p.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
  };

  for (const block of blocks) {
    const { ctx } = current;
    if (block.type === 'table-row' && block.cells && block.cells.length > 0) {
      const rowH = Math.round(24 * scale);
      if (cursorY + rowH > canvasH - marginY) {
        await flushPage();
        pageNumber++;
        current = createBlankCanvas(pageNumber);
        cursorY = marginY + Math.round(12 * scale);
      }
      const cCtx = current.ctx;
      const cellCount = block.cells.length;
      const cellW = contentW / cellCount;
      cCtx.font = `400 ${Math.round(10.5 * scale)}px "Cairo", "Plus Jakarta Sans", sans-serif`;
      block.cells.forEach((cellText, idx) => {
        const colIdx = block.rtl ? cellCount - 1 - idx : idx;
        const cellX = marginX + colIdx * cellW;
        cCtx.strokeStyle = '#cbd5e1';
        cCtx.lineWidth = 1.5;
        cCtx.strokeRect(cellX, cursorY, cellW, rowH);
        cCtx.fillStyle = '#0f172a';
        cCtx.direction = block.rtl ? 'rtl' : 'ltr';
        cCtx.textAlign = block.rtl ? 'right' : 'left';
        const textX = block.rtl ? cellX + cellW - 8 * scale : cellX + 8 * scale;
        cCtx.fillText(
          cellText.slice(0, 42),
          textX,
          cursorY + Math.round(16 * scale),
          cellW - 16 * scale
        );
      });
      cursorY += rowH;
      continue;
    }

    const fontSize =
      block.type === 'h1'
        ? Math.round(18 * scale)
        : block.type === 'h2'
        ? Math.round(14.5 * scale)
        : Math.round(11.5 * scale);
    const fontWeight = block.type === 'h1' || block.type === 'h2' ? '700' : '400';
    const lineHeight = Math.round(fontSize * 1.55);

    ctx.font = `${fontWeight} ${fontSize}px "Cairo", "Plus Jakarta Sans", sans-serif`;
    const lines = wrapTextLines(ctx, block.text, contentW);

    for (const line of lines) {
      if (cursorY + lineHeight > canvasH - marginY) {
        await flushPage();
        pageNumber++;
        current = createBlankCanvas(pageNumber);
        cursorY = marginY + Math.round(12 * scale);
      }
      const activeCtx = current.ctx;
      activeCtx.font = `${fontWeight} ${fontSize}px "Cairo", "Plus Jakarta Sans", sans-serif`;
      activeCtx.fillStyle = block.type === 'h1' || block.type === 'h2' ? '#0f172a' : '#1e293b';
      activeCtx.direction = block.rtl ? 'rtl' : 'ltr';
      activeCtx.textAlign = block.rtl ? 'right' : 'left';
      const xPos = block.rtl ? canvasW - marginX : marginX;
      activeCtx.fillText(line, xPos, cursorY);
      cursorY += lineHeight;
    }

    cursorY += Math.round(8 * scale);
  }

  await flushPage();
}

async function convertExcelToPdfPages(
  doc: PDFDocument,
  item: UploadedFileItem,
  settings: PrintSettings
): Promise<void> {
  const arrayBuffer = await item.file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  const targetSheetName =
    item.selectedExcelSheet && workbook.SheetNames.includes(item.selectedExcelSheet)
      ? item.selectedExcelSheet
      : settings.excelSheetName && workbook.SheetNames.includes(settings.excelSheetName)
      ? settings.excelSheetName
      : workbook.SheetNames[0];

  const worksheet = workbook.Sheets[targetSheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  const rows: string[][] = rawRows.map((r) =>
    (Array.isArray(r) ? r : []).map((cell) => (cell === null || cell === undefined ? '' : String(cell).trim()))
  );

  // Trim trailing empty columns
  let maxCols = 1;
  rows.forEach((r) => {
    for (let i = r.length - 1; i >= 0; i--) {
      if (r[i] !== '') {
        maxCols = Math.max(maxCols, i + 1);
        break;
      }
    }
  });

  const normalizedRows =
    rows.length > 0
      ? rows.map((r) => {
          const slice = r.slice(0, maxCols);
          while (slice.length < maxCols) slice.push('');
          return slice;
        })
      : [['Empty Sheet']];

  const isSheetRtl = normalizedRows
    .slice(0, 10)
    .some((r) => r.some((cell) => hasArabicChars(cell)));

  const paper = PAPER_DIMENSIONS[settings.paperSize];
  const isLandscape =
    settings.orientation === 'landscape' ||
    (settings.orientation === 'auto' && maxCols > 5);
  const pageW = isLandscape ? paper.heightPt : paper.widthPt;
  const pageH = isLandscape ? paper.widthPt : paper.heightPt;

  const scale = 2.4;
  const canvasW = Math.round(pageW * scale);
  const canvasH = Math.round(pageH * scale);
  const marginX = Math.round(32 * scale);
  const marginY = Math.round(42 * scale);
  const availTableW = canvasW - marginX * 2;

  // Compute proportional column widths based on character length
  const colWeights = new Array(maxCols).fill(6);
  normalizedRows.slice(0, 60).forEach((r) => {
    r.forEach((val, cIdx) => {
      colWeights[cIdx] = Math.max(colWeights[cIdx], Math.min(36, val.length + 3));
    });
  });
  const totalWeight = colWeights.reduce((a, b) => a + b, 0) || 1;
  const colWidths = colWeights.map((w) => (w / totalWeight) * availTableW);

  const rowH = Math.round((settings.excelFitColumns && maxCols > 8 ? 20 : 25) * scale);
  const fontSize = Math.round(
    (settings.excelFitColumns && maxCols > 8 ? Math.max(7.5, 11 - maxCols * 0.25) : 10.5) * scale
  );

  const headerRow = normalizedRows[0];
  const dataRows = normalizedRows.slice(1);
  const usableH = canvasH - marginY * 2 - Math.round(28 * scale);
  const rowsPerPage = Math.max(1, Math.floor(usableH / rowH) - 1);

  const totalChunks = Math.max(1, Math.ceil(dataRows.length / rowsPerPage));

  for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
    const chunkRows = dataRows.slice(chunkIdx * rowsPerPage, (chunkIdx + 1) * rowsPerPage);
    const pageRows = [headerRow, ...chunkRows];

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Sheet title bar
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${Math.round(12 * scale)}px "Cairo", "Plus Jakarta Sans", sans-serif`;
    ctx.direction = isSheetRtl ? 'rtl' : 'ltr';
    ctx.textAlign = isSheetRtl ? 'right' : 'left';
    const titleX = isSheetRtl ? canvasW - marginX : marginX;
    ctx.fillText(
      `${item.name} — [${targetSheetName}]`,
      titleX,
      marginY - Math.round(10 * scale)
    );

    ctx.fillStyle = '#64748b';
    ctx.font = `400 ${Math.round(9.5 * scale)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = isSheetRtl ? 'left' : 'right';
    const pageNumX = isSheetRtl ? marginX : canvasW - marginX;
    ctx.fillText(
      `Page ${chunkIdx + 1}/${totalChunks}`,
      pageNumX,
      marginY - Math.round(10 * scale)
    );

    let y = marginY + Math.round(6 * scale);

    pageRows.forEach((rowCells, rIdx) => {
      const isHeader = rIdx === 0;
      ctx.fillStyle = isHeader
        ? '#0f172a'
        : rIdx % 2 === 0
        ? '#f8fafc'
        : '#ffffff';
      ctx.fillRect(marginX, y, availTableW, rowH);

      let xCursor = isSheetRtl ? canvasW - marginX : marginX;

      rowCells.forEach((cellVal, cIdx) => {
        const w = colWidths[cIdx];
        const cellLeft = isSheetRtl ? xCursor - w : xCursor;

        ctx.strokeStyle = isHeader ? '#334155' : '#cbd5e1';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(cellLeft, y, w, rowH);

        ctx.fillStyle = isHeader ? '#ffffff' : '#0f172a';
        ctx.font = `${isHeader ? '700' : '400'} ${fontSize}px "Cairo", "Plus Jakarta Sans", sans-serif`;
        const cellRtl = hasArabicChars(cellVal) || isSheetRtl;
        ctx.direction = cellRtl ? 'rtl' : 'ltr';
        ctx.textAlign = cellRtl ? 'right' : 'left';

        const pad = Math.round(6 * scale);
        const textX = cellRtl ? cellLeft + w - pad : cellLeft + pad;
        const textY = y + Math.round(rowH * 0.66);

        ctx.save();
        ctx.beginPath();
        ctx.rect(cellLeft + 2, y + 2, Math.max(1, w - 4), rowH - 4);
        ctx.clip();
        ctx.fillText(cellVal, textX, textY);
        ctx.restore();

        xCursor = isSheetRtl ? xCursor - w : xCursor + w;
      });

      y += rowH;
    });

    const jpgBytes = await canvasToJpegBytes(canvas, 0.92);
    const embedded = await doc.embedJpg(jpgBytes);
    const p = doc.addPage([pageW, pageH]);
    p.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
  }
}

/**
 * Generates a realistic 4-page bilingual (Arabic + English) sample PDF file
 * so users can immediately test N-Up, RTL/LTR Booklet saddle-stitching, and 2x2 Poster tiling.
 */
export async function createSample4PagePdfFile(): Promise<File> {
  const doc = await PDFDocument.create();
  const pageW = 595.28; // A4 width
  const pageH = 841.89; // A4 height
  const scale = 2.0;

  const pagesInfo = [
    {
      num: 1,
      titleAr: 'الصفحة الأولى — الغلاف الرئيسي (Page 1)',
      subAr: 'نموذج اختبار حقيقي لمحرك الطباعة وفرض الصفحات Print Amir',
      titleEn: 'Front Cover — Saddle-Stitch & N-Up Calibration Sheet',
      color: '#10b981',
      notes: [
        '• في وضع الكتيب العربي (RTL Booklet): تطبع الصفحة 1 على يمين الوجه الأمامي بجانب الصفحة 4.',
        '• في وضع الكتيب الإنجليزي (LTR Booklet): تطبع الصفحة 1 علىيمين الوجه الأمامي والصفحة 4 على اليسار.',
        '• في وضع البوستر (2×2 Poster): يتم تقسيم هذه الصفحة رياضياً على 4 ورقات كاملة مع علامات القص.',
      ],
    },
    {
      num: 2,
      titleAr: 'الصفحة الثانية — المحتوى الداخلي الأيمن/الأيسر (Page 2)',
      subAr: 'دعم كامل لملفات PDF والصور وملفات Word (.docx) وملفات Excel (.xlsx)',
      titleEn: 'Inside Spread A — Technical Specifications & Matrix',
      color: '#06b6d4',
      notes: [
        '• طابعة Kyocera TASKalfa 5052ci (IP: 192.168.1.201 — KM292BD5) ألوان ليزر.',
        '• طابعة Kyocera TASKalfa 5002i (IP: 192.168.1.200 — KM898FF0) أبيض وأسود.',
        '• معادلة التحويل الحقيقي للأبيض والأسود: Y = 0.299R + 0.587G + 0.114B.',
      ],
    },
    {
      num: 3,
      titleAr: 'الصفحة الثالثة — الجداول والرسوم الهندسية (Page 3)',
      subAr: 'اختبار دقة الطباعة (100 DPI مسودة / 180 DPI قياسية / 300 DPI احترافية)',
      titleEn: 'Inside Spread B — High-Resolution Vector & Raster Grid',
      color: '#3b82f6',
      notes: [
        '• يدعم الطباعة على الوجهين تلقائياً (Long-Edge / Short-Edge) أو يدوياً (خطوتين).',
        '• يدعم تجميع النسخ (Collate ON: 1,2,3, 1,2,3) أو بدون تجميع (1,1, 2,2, 3,3).',
        '• جميع السجلات تحفظ تلقائياً في قاعدة بيانات IndexedDB المحلية.',
      ],
    },
    {
      num: 4,
      titleAr: 'الصفحة الرابعة — الغلاف الخلفي للكتيب (Page 4)',
      subAr: 'جاهز للطباعة الفورية عبر AirPrint و Mopria و Windows Spooler و TCP 9100',
      titleEn: 'Back Cover — Final Calibration & Alignment Target',
      color: '#8b5cf6',
      notes: [
        '• تأكد من ظهور خط الطي المتقطع في منتصف الورقة عند اختيار وضع الكتيب (Booklet).',
        '• يمكنك تكبير المعاينة (Zoom) للتأكد من الهوامش وعلامات القص بدقة 100%.',
        '• Print Amir — Designed & Engineered by Amir Lamay.',
      ],
    },
  ];

  for (const info of pagesInfo) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(pageW * scale);
    canvas.height = Math.round(pageH * scale);
    const ctx = canvas.getContext('2d')!;

    // White sheet background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Outer calibration border
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 6 * scale;
    ctx.strokeRect(28 * scale, 28 * scale, canvas.width - 56 * scale, canvas.height - 56 * scale);

    // Top banner
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(44 * scale, 44 * scale, canvas.width - 88 * scale, 96 * scale);

    ctx.fillStyle = info.color;
    ctx.font = `700 ${Math.round(21 * scale)}px "Cairo", "Plus Jakarta Sans", sans-serif`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText(info.titleAr, canvas.width - 64 * scale, 84 * scale);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = `400 ${Math.round(13 * scale)}px "Cairo", "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(info.subAr, canvas.width - 64 * scale, 118 * scale);

    // Large center page number badge for crystal-clear N-up / Booklet / Poster verification
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(canvas.width / 2, 340 * scale, 120 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5 * scale;
    ctx.strokeStyle = info.color;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${Math.round(115 * scale)}px "IBM Plex Mono", monospace`;
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(info.num), canvas.width / 2, 345 * scale);
    ctx.textBaseline = 'alphabetic';

    // English subtitle below circle
    ctx.fillStyle = '#334155';
    ctx.font = `700 ${Math.round(15 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(info.titleEn, canvas.width / 2, 505 * scale);

    // Bullet points box
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(56 * scale, 540 * scale, canvas.width - 112 * scale, 190 * scale);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2 * scale;
    ctx.strokeRect(56 * scale, 540 * scale, canvas.width - 112 * scale, 190 * scale);

    ctx.fillStyle = '#0f172a';
    ctx.font = `600 ${Math.round(13.5 * scale)}px "Cairo", sans-serif`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    info.notes.forEach((line, idx) => {
      ctx.fillText(line, canvas.width - 76 * scale, (585 + idx * 48) * scale);
    });

    // Bottom corner calibration targets
    ctx.fillStyle = '#64748b';
    ctx.font = `600 ${Math.round(11 * scale)}px "IBM Plex Mono", monospace`;
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillText(`PRINT AMIR CALIBRATION // PAGE ${info.num} OF 4`, 56 * scale, canvas.height - 52 * scale);
    ctx.textAlign = 'right';
    ctx.fillText(`ISO A4 (210 × 297 mm)`, canvas.width - 56 * scale, canvas.height - 52 * scale);

    const jpgBytes = await canvasToJpegBytes(canvas, 0.9);
    const embedded = await doc.embedJpg(jpgBytes);
    const page = doc.addPage([pageW, pageH]);
    page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
  }

  const pdfBytes = await doc.save();
  return new File([new Uint8Array(pdfBytes)], 'Print-Amir-Calibration-4Pages.pdf', {
    type: 'application/pdf',
  });
}

/**
 * Merges all uploaded files (PDF, Images, Word .docx, Excel .xlsx/.csv) into a unified source PDFDocument.
 */
export async function buildUnifiedSourcePdf(
  items: UploadedFileItem[],
  settings: PrintSettings
): Promise<Uint8Array> {
  // Fast zero-copy path for single PDF file
  if (items.length === 1 && items[0].fileType === 'pdf') {
    const rawBytes = new Uint8Array(await items[0].file.arrayBuffer());
    // Verify PDF is readable by pdf-lib; if valid, return bytes directly
    await PDFDocument.load(rawBytes, { ignoreEncryption: true });
    return rawBytes;
  }

  const mergedPdf = await PDFDocument.create();

  for (const item of items) {
    if (item.fileType === 'pdf') {
      const buffer = await item.file.arrayBuffer();
      const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
      const indices = srcDoc.getPageIndices();
      const copiedPages = await mergedPdf.copyPages(srcDoc, indices);
      copiedPages.forEach((p) => mergedPdf.addPage(p));
    } else if (item.fileType === 'image') {
      await convertImageToPdfPage(mergedPdf, item.file, settings);
    } else if (item.fileType === 'word') {
      await convertWordToPdfPages(mergedPdf, item.file, settings);
    } else if (item.fileType === 'excel') {
      await convertExcelToPdfPages(mergedPdf, item, settings);
    }
  }

  return mergedPdf.save();
}

/**
 * Generates a 2-page duplex-aligned PDF for "بطاقة (ID Card)" mode:
 * Page 1 (Front) and Page 2 (Back) centered at exact matching coordinates on 1 physical sheet.
 */
export async function buildIdCardPdfBytes(
  frontFile: File | null,
  backFile: File | null,
  settings: PrintSettings
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const paper = PAPER_DIMENSIONS[settings.paperSize];
  const isLandscape = settings.orientation === 'landscape';
  const pageW = isLandscape ? paper.heightPt : paper.widthPt;
  const pageH = isLandscape ? paper.widthPt : paper.heightPt;

  const marginMm = settings.autoFitMargins ? 10 : 6;
  const marginPt = marginMm * (72 / 25.4);
  // Standard CR80 ID card width ~85.6mm (242.65pt) scaled comfortably for clear printing while centered identically on both sides
  const targetBoxW = Math.min(pageW - marginPt * 2, Math.max(255, pageW * 0.56));
  const targetBoxH = Math.min(pageH - marginPt * 2, pageH * 0.42);

  const drawSide = async (file: File | null) => {
    const page = doc.addPage([pageW, pageH]);
    if (!file) return;
    const embedded = await embedImageFileForPdf(doc, file);
    const imgW = embedded.width || 856;
    const imgH = embedded.height || 540;
    const ratio = Math.min(targetBoxW / imgW, targetBoxH / imgH);
    const drawW = imgW * ratio;
    const drawH = imgH * ratio;
    const drawX = (pageW - drawW) / 2;
    const drawY = (pageH - drawH) / 2;
    page.drawImage(embedded, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    });
  };

  await drawSide(frontFile);
  await drawSide(backFile);

  return doc.save();
}
