export type Language = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark';

export type SupportedFileType = 'pdf' | 'image' | 'word' | 'excel';

export type PaperSizeKey = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal' | 'B5';

export type PaperOrientation = 'auto' | 'portrait' | 'landscape';

export type DuplexMode = 'simplex' | 'duplex-long' | 'duplex-short' | 'manual-duplex';

export type LayoutMode = 'repeat' | 'nup' | 'booklet' | 'poster' | 'idcard';

export type RepeatCount = 1 | 2 | 4;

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
    labelAr: 'A4',
    labelEn: 'A4',
    widthMm: 210,
    heightMm: 297,
    widthPt: 595.28,
    heightPt: 841.89,
  },
  A3: {
    key: 'A3',
    labelAr: 'A3',
    labelEn: 'A3',
    widthMm: 297,
    heightMm: 420,
    widthPt: 841.89,
    heightPt: 1190.55,
  },
  A5: {
    key: 'A5',
    labelAr: 'A5',
    labelEn: 'A5',
    widthMm: 148,
    heightMm: 210,
    widthPt: 419.53,
    heightPt: 595.28,
  },
  Letter: {
    key: 'Letter',
    labelAr: 'Letter',
    labelEn: 'Letter',
    widthMm: 215.9,
    heightMm: 279.4,
    widthPt: 612,
    heightPt: 792,
  },
  Legal: {
    key: 'Legal',
    labelAr: 'Legal',
    labelEn: 'Legal',
    widthMm: 215.9,
    heightMm: 355.6,
    widthPt: 612,
    heightPt: 1008,
  },
  B5: {
    key: 'B5',
    labelAr: 'B5',
    labelEn: 'B5',
    widthMm: 176,
    heightMm: 250,
    widthPt: 498.9,
    heightPt: 708.66,
  },
};

export interface PrintSettings {
  paperSize: PaperSizeKey;
  orientation: PaperOrientation;
  autoFitMargins: boolean; // Default ON: safe 6mm margins & proportional scaling
  duplexMode: DuplexMode;
  layoutMode: LayoutMode;
  repeatCount: RepeatCount; // 1x, 2x, 4x same-page repeat
  repeatCutMarks: boolean;
  nUpPages: NUpPages;
  nUpBorders: boolean;
  readingDirection: ReadingDirection;
  bookletDirection: ReadingDirection;
  posterTargetPage: number;
  posterOverlapMm: number;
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
  port: number;
  isColor: boolean;
  maxPaperSize: PaperSizeKey;
  supportedSizes: PaperSizeKey[];
  supportsDuplex: boolean;
  isBuiltIn?: boolean;
  specsAr: string;
  specsEn: string;
}

export interface DiscoveredPrinter {
  ip: string;
  port: number;
  brandGuess: PrinterProfile['brand'];
  name: string;
  via: 'bridge-tcp' | 'web-probe';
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
  physicalSheetCount: number;
  effectiveWidthPt: number;
  effectiveHeightPt: number;
  isLandscape: boolean;
  impositionSummary: string;
}
