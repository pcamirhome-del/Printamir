export type Language = 'ar' | 'en';

export type SupportedFileType = 'pdf' | 'image' | 'word' | 'excel';

export type PaperSizeKey = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal' | 'B5';

export type PaperOrientation = 'auto' | 'portrait' | 'landscape';

export type DuplexMode = 'simplex' | 'duplex-long' | 'duplex-short' | 'manual-duplex';

export type LayoutMode = 'nup' | 'booklet' | 'poster';

export type NUpPages = 1 | 2 | 4 | 6 | 8 | 9 | 16;

export type ReadingDirection = 'rtl' | 'ltr';

export type ImageScaleMode = 'fit' | 'fill' | 'original';

export type ColorMode = 'color' | 'grayscale';

export type PrintQuality = 'draft' | 'standard' | 'high';

export type PageRangeMode = 'all' | 'current' | 'custom';

export interface PaperDimension {
  key: PaperSizeKey;
  labelAr: string;
  labelEn: string;
  widthMm: number;
  heightMm: number;
  widthPt: number;
  heightPt: number;
}

export const PAPER_DIMENSIONS: Record<PaperSizeKey, PaperDimension> = {
  A4: {
    key: 'A4',
    labelAr: 'A4 (210 × 297 مم)',
    labelEn: 'A4 (210 × 297 mm)',
    widthMm: 210,
    heightMm: 297,
    widthPt: 595.28,
    heightPt: 841.89,
  },
  A3: {
    key: 'A3',
    labelAr: 'A3 (297 × 420 مم)',
    labelEn: 'A3 (297 × 420 mm)',
    widthMm: 297,
    heightMm: 420,
    widthPt: 841.89,
    heightPt: 1190.55,
  },
  A5: {
    key: 'A5',
    labelAr: 'A5 (148 × 210 مم)',
    labelEn: 'A5 (148 × 210 mm)',
    widthMm: 148,
    heightMm: 210,
    widthPt: 419.53,
    heightPt: 595.28,
  },
  Letter: {
    key: 'Letter',
    labelAr: 'Letter (215.9 × 279.4 مم)',
    labelEn: 'Letter (215.9 × 279.4 mm)',
    widthMm: 215.9,
    heightMm: 279.4,
    widthPt: 612,
    heightPt: 792,
  },
  Legal: {
    key: 'Legal',
    labelAr: 'Legal (215.9 × 355.6 مم)',
    labelEn: 'Legal (215.9 × 355.6 mm)',
    widthMm: 215.9,
    heightMm: 355.6,
    widthPt: 612,
    heightPt: 1008,
  },
  B5: {
    key: 'B5',
    labelAr: 'B5 (176 × 250 مم)',
    labelEn: 'B5 (176 × 250 mm)',
    widthMm: 176,
    heightMm: 250,
    widthPt: 498.9,
    heightPt: 708.66,
  },
};

export interface PrintSettings {
  paperSize: PaperSizeKey;
  orientation: PaperOrientation;
  duplexMode: DuplexMode;
  layoutMode: LayoutMode;
  nUpPages: NUpPages;
  nUpBorders: boolean;
  readingDirection: ReadingDirection;
  bookletDirection: ReadingDirection;
  posterTargetPage: number; // 1-indexed
  posterOverlapMm: number; // e.g., 5mm or 0mm
  posterCutMarks: boolean;
  imageScaleMode: ImageScaleMode;
  excelFitColumns: boolean;
  excelSheetName: string;
  copies: number;
  collate: boolean;
  pageRangeMode: PageRangeMode;
  customPageRange: string;
  colorMode: ColorMode;
  quality: PrintQuality;
}

export interface UploadedFileItem {
  id: string;
  file: File;
  name: string;
  size: number;
  fileType: SupportedFileType;
  excelSheets?: string[];
  selectedExcelSheet?: string;
}

export interface PrinterProfile {
  id: string;
  name: string;
  brand: 'Kyocera' | 'HP' | 'Dell' | 'Generic';
  model: string;
  ipAddress: string;
  hostname: string;
  port: number; // 9100 or 631
  isColor: boolean; // false = Monochrome (B&W)
  maxPaperSize: PaperSizeKey;
  supportedSizes: PaperSizeKey[];
  supportsDuplex: boolean;
  isBuiltIn?: boolean;
  specsAr: string;
  specsEn: string;
}

export interface PrintLogEntry {
  id: string;
  fileName: string;
  fileType: SupportedFileType;
  fileSize: number;
  timestamp: number;
  printerName: string;
  printerIp: string;
  paperSize: PaperSizeKey;
  orientation: PaperOrientation;
  duplexMode: DuplexMode;
  layoutMode: string;
  colorMode: ColorMode;
  quality: PrintQuality;
  copies: number;
  collate: boolean;
  totalSheets: number;
  thumbnailDataUrl?: string;
}

export interface ImposedOutputResult {
  finalPdfBytes: Uint8Array;
  oddPagesPdfBytes?: Uint8Array;
  evenReversedPdfBytes?: Uint8Array;
  totalSourcePages: number;
  totalOutputSheets: number;
  physicalSheetCount: number; // taking duplex into account
  effectiveWidthPt: number;
  effectiveHeightPt: number;
  isLandscape: boolean;
  impositionSummary: string;
}
