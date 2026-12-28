export type OcrLanguage = 'eng' | 'fra' | 'ara';

export type ThemeMode = 'light' | 'sepia' | 'dark';

export type FontFamilyPreset = 'serif' | 'sans' | 'mono';

export type PageSizePreset = 'phone' | 'a6' | 'trade6x9';

export interface TypographyPreset {
  id: string;
  name: string;
  description: string;
  fontFamily: FontFamilyPreset;
  fontSize: number; // pt
  lineHeight: number; // multiplier, e.g. 1.55
  marginPt: number; // pt
  theme: ThemeMode;
  pageSize: PageSizePreset;
  isBuiltIn?: boolean;
}

export type BlockType = 'heading' | 'paragraph';

export interface BookBlock {
  id: string;
  type: BlockType;
  level?: 1 | 2 | 3;
  text: string;
  sourcePage: number;
}

export interface TocEntry {
  id: string;
  title: string;
  level: 1 | 2 | 3;
  sourcePage: number;
}

export interface PageInspectionResult {
  pageNumber: number;
  source: 'native' | 'ocr';
  charCount: number;
  ocrConfidence?: number;
}

export type DocumentCategory = 'articles' | 'papers' | 'manuals';

export interface CleanupOptions {
  stripHeaders: boolean;
  reflowColumns: boolean;
  enableOcr: boolean;
}

export interface BookDocument {
  id: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  totalPages: number;
  category?: DocumentCategory;
  ocrLanguages: OcrLanguage[];
  presetId: string;
  cleanupOptions?: CleanupOptions;
  blocks: BookBlock[];
  toc: TocEntry[];
  inspections: PageInspectionResult[];
  /** Reading progress 0-100 and current reader page (1-indexed) */
  readingProgress?: number;
  currentReaderPage?: number;
  /** Optional original PDF bytes stored locally for side-by-side comparison */
  originalPdfBytes?: ArrayBuffer;
  createdAt: number;
  updatedAt: number;
}

export type ConversionStage =
  | 'idle'
  | 'inspecting'
  | 'ocr'
  | 'structuring'
  | 'building'
  | 'done'
  | 'paused'
  | 'cancelled'
  | 'error';

export interface ConversionProgress {
  stage: ConversionStage;
  currentPage: number;
  totalPages: number;
  nativePages: number;
  ocrPages: number;
  ocrSubProgress: number; // 0-1 for current page
  elapsedMs: number;
  estimatedRemainingMs: number | null;
  statusText: string;
  previewSnippet?: string;
  errorMessage?: string;
}

export interface RawLine {
  text: string;
  fontSize?: number;
}

export interface RawPageContent {
  pageNumber: number;
  source: 'native' | 'ocr';
  lines: RawLine[];
}

export interface ConversionJob {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  totalPages: number;
  completedPages: number;
  ocrLanguages: OcrLanguage[];
  presetId: string;
  category?: DocumentCategory;
  cleanupOptions: CleanupOptions;
  rawPages: RawPageContent[];
  inspections: PageInspectionResult[];
  pdfBytes: ArrayBuffer;
  status: 'running' | 'paused';
  updatedAt: number;
}

export interface ActiveConversionTask {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  status: 'queued' | 'running' | 'paused';
  progress: ConversionProgress;
  file?: File;
  resumeJob?: ConversionJob;
  ocrLanguages: OcrLanguage[];
  presetId: string;
  category?: DocumentCategory;
  cleanupOptions: CleanupOptions;
}
