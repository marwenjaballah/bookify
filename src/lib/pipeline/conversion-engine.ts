import * as pdfjsLib from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import {
  BookDocument,
  CleanupOptions,
  ConversionJob,
  ConversionProgress,
  DocumentCategory,
  OcrLanguage,
  PageInspectionResult,
  RawLine,
  RawPageContent,
} from '@/types/book';
import { structurePages } from '@/lib/structurer';
import { deleteConversionJob, saveBook, saveConversionJob } from '@/lib/db';
import { isRtlText } from '@/lib/rtl';
import type { OcrWorkerInMessage, OcrWorkerOutMessage } from '@/workers/ocr.worker';

const MIN_NATIVE_CHARS_PER_PAGE = 40;
const OCR_RENDER_SCALE = 2.4;

function configurePdfWorker(): void {
  if (typeof window === 'undefined') return;
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
}

interface TextSegment {
  xStart: number;
  xEnd: number;
  y: number;
  fontSize: number;
  text: string;
}

/**
 * Joins PDF text items into clean lines, respecting actual horizontal kerning/word gaps
 * and splitting multi-column regions into top-to-bottom column order.
 */
function groupTextItemsIntoLines(items: TextItem[], reflowColumns = true): RawLine[] {
  const valid = items.filter((it) => it.str && it.str.length > 0);
  if (valid.length === 0) return [];

  // 1. Sort top-to-bottom (PDF Y grows upward), then left-to-right
  const sorted = [...valid].sort((a, b) => {
    const ay = a.transform[5];
    const by = b.transform[5];
    if (Math.abs(by - ay) > 3) return by - ay;
    return a.transform[4] - b.transform[4];
  });

  // 2. Group into visual rows (same Y baseline)
  const rows: TextItem[][] = [];
  let currentRow: TextItem[] = [];
  let rowY: number | null = null;

  for (const item of sorted) {
    const y = item.transform[5];
    const fontSize = Math.hypot(item.transform[0], item.transform[1]) || item.height || 11;

    if (rowY !== null && Math.abs(y - rowY) > Math.max(4, fontSize * 0.45)) {
      if (currentRow.length > 0) rows.push(currentRow);
      currentRow = [item];
      rowY = y;
    } else {
      currentRow.push(item);
      if (rowY === null) rowY = y;
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);

  // 3. Within each row, sort left-to-right and split into segments by wide column gutters
  const rowSegments: TextSegment[][] = [];
  for (const row of rows) {
    row.sort((a, b) => a.transform[4] - b.transform[4]);

    const segments: TextSegment[] = [];
    let segText = '';
    let segXStart = 0;
    let prevEndX = 0;
    let segY = row[0].transform[5];
    let sizeSum = 0;
    let sizeCount = 0;

    const flushSeg = () => {
      const trimmed = segText.trim();
      if (trimmed) {
        segments.push({
          xStart: segXStart,
          xEnd: prevEndX,
          y: segY,
          fontSize: sizeCount > 0 ? sizeSum / sizeCount : 11,
          text: trimmed,
        });
      }
      segText = '';
      sizeSum = 0;
      sizeCount = 0;
    };

    for (const item of row) {
      const str = item.str;
      const x = item.transform[4];
      const y = item.transform[5];
      const fontSize = Math.hypot(item.transform[0], item.transform[1]) || item.height || 11;
      const itemWidth = item.width > 0 ? item.width : str.length * fontSize * 0.45;

      if (!segText) {
        segText = str;
        segXStart = x;
        prevEndX = x + itemWidth;
        segY = y;
        sizeSum = fontSize;
        sizeCount = 1;
        continue;
      }

      const gap = x - prevEndX;
      const columnGutterThreshold = Math.max(18, fontSize * 2.2);
      const wordSpaceThreshold = Math.max(1.2, fontSize * 0.18);

      if (reflowColumns && gap > columnGutterThreshold) {
        flushSeg();
        segText = str;
        segXStart = x;
        prevEndX = x + itemWidth;
        segY = y;
        sizeSum = fontSize;
        sizeCount = 1;
      } else {
        const needsSpace =
          gap > wordSpaceThreshold && !segText.endsWith(' ') && !str.startsWith(' ');
        segText += (needsSpace ? ' ' : '') + str;
        prevEndX = Math.max(prevEndX, x + itemWidth);
        sizeSum += fontSize;
        sizeCount += 1;
      }
    }
    flushSeg();

    if (segments.length > 0) {
      rowSegments.push(segments);
    }
  }

  // 4. Reorder consecutive multi-column rows so each column reads top-to-bottom
  const lines: RawLine[] = [];
  let i = 0;
  while (i < rowSegments.length) {
    const row = rowSegments[i];

    // If single-column row, emit directly with paragraph gap detection
    if (!reflowColumns || row.length <= 1) {
      for (const seg of row) {
        lines.push({ text: seg.text, fontSize: seg.fontSize });
      }
      if (i + 1 < rowSegments.length) {
        const nextY = rowSegments[i + 1][0].y;
        const avgSize = row[0].fontSize;
        if (row[0].y - nextY > avgSize * 1.65) {
          lines.push({ text: '' });
        }
      }
      i++;
      continue;
    }

    // Collect contiguous multi-column rows (allowing 1-segment continuation rows that align with an existing column)
    const blockRows: TextSegment[][] = [row];
    const colAnchors: number[] = row.map((s) => s.xStart);
    let j = i + 1;

    while (j < rowSegments.length) {
      const nextRow = rowSegments[j];
      const yGap = blockRows[blockRows.length - 1][0].y - nextRow[0].y;
      if (yGap > nextRow[0].fontSize * 3.5) break;

      if (nextRow.length >= 2) {
        blockRows.push(nextRow);
        for (const seg of nextRow) {
          if (!colAnchors.some((a) => Math.abs(a - seg.xStart) < 40)) {
            colAnchors.push(seg.xStart);
          }
        }
        j++;
      } else if (
        nextRow.length === 1 &&
        colAnchors.some((a) => Math.abs(a - nextRow[0].xStart) < 40)
      ) {
        blockRows.push(nextRow);
        j++;
      } else {
        break;
      }
    }

    const regionIsRtl = isRtlText(blockRows.flat().map((s) => s.text).join(' '));
    colAnchors.sort((a, b) => (regionIsRtl ? b - a : a - b));

    // Emit column-by-column
    for (let c = 0; c < colAnchors.length; c++) {
      const anchor = colAnchors[c];
      let prevSegY: number | null = null;

      for (const bRow of blockRows) {
        const matching = bRow.filter((seg) => {
          // Assign to nearest column anchor
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let k = 0; k < colAnchors.length; k++) {
            const d = Math.abs(colAnchors[k] - seg.xStart);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = k;
            }
          }
          return bestIdx === c && Math.abs(anchor - seg.xStart) < 80;
        });

        for (const seg of matching) {
          if (prevSegY !== null && prevSegY - seg.y > seg.fontSize * 1.65) {
            lines.push({ text: '' });
          }
          lines.push({ text: seg.text, fontSize: seg.fontSize });
          prevSegY = seg.y;
        }
      }
      // Blank line between columns/cards so they don't merge into one paragraph
      lines.push({ text: '' });
    }

    i = j;
  }

  return lines;
}

export class ConversionController {
  private paused = false;
  private cancelled = false;
  private resumeResolver: (() => void) | null = null;
  private ocrWorker: Worker | null = null;

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    if (this.resumeResolver) {
      this.resumeResolver();
      this.resumeResolver = null;
    }
  }

  cancel(): void {
    this.cancelled = true;
    this.resume();
    this.cleanupWorker();
  }

  private async waitIfPaused(onPaused: () => void): Promise<void> {
    if (!this.paused) return;
    onPaused();
    await new Promise<void>((resolve) => {
      this.resumeResolver = resolve;
    });
  }

  private cleanupWorker(): void {
    if (this.ocrWorker) {
      this.ocrWorker.postMessage({ type: 'terminate' } satisfies OcrWorkerInMessage);
      this.ocrWorker.terminate();
      this.ocrWorker = null;
    }
  }

  private ensureOcrWorker(languages: OcrLanguage[]): Promise<Worker> {
    if (this.ocrWorker) return Promise.resolve(this.ocrWorker);

    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('../../workers/ocr.worker.ts', import.meta.url), {
        type: 'module',
      });

      const onInitMessage = (event: MessageEvent<OcrWorkerOutMessage>) => {
        if (event.data.type === 'ready') {
          worker.removeEventListener('message', onInitMessage);
          this.ocrWorker = worker;
          resolve(worker);
        } else if (event.data.type === 'error') {
          worker.removeEventListener('message', onInitMessage);
          worker.terminate();
          reject(new Error(event.data.message));
        }
      };

      worker.addEventListener('message', onInitMessage);
      worker.postMessage({ type: 'init', languages } satisfies OcrWorkerInMessage);
    });
  }

  private runOcrOnCanvas(
    worker: Worker,
    pageNumber: number,
    canvas: HTMLCanvasElement,
    onProgress: (subProgress: number) => void
  ): Promise<{ text: string; confidence: number }> {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return Promise.reject(new Error('Canvas 2D context unavailable'));
    }
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const buffer = imageData.data.buffer;

    return new Promise((resolve, reject) => {
      const handler = (event: MessageEvent<OcrWorkerOutMessage>) => {
        const msg = event.data;
        if (msg.type === 'progress' && msg.pageNumber === pageNumber) {
          onProgress(msg.progress);
        } else if (msg.type === 'result' && msg.pageNumber === pageNumber) {
          worker.removeEventListener('message', handler);
          resolve({ text: msg.text, confidence: msg.confidence });
        } else if (msg.type === 'error') {
          worker.removeEventListener('message', handler);
          reject(new Error(msg.message));
        }
      };

      worker.addEventListener('message', handler);
      worker.postMessage(
        {
          type: 'recognize',
          pageNumber,
          width: canvas.width,
          height: canvas.height,
          buffer,
        } satisfies OcrWorkerInMessage,
        [buffer]
      );
    });
  }

  async convertPdf(params: {
    file?: File;
    resumeJob?: ConversionJob;
    ocrLanguages: OcrLanguage[];
    presetId: string;
    category?: DocumentCategory;
    cleanupOptions?: CleanupOptions;
    onProgress: (progress: ConversionProgress) => void;
  }): Promise<BookDocument | null> {
    const {
      file,
      resumeJob,
      ocrLanguages,
      presetId,
      category,
      cleanupOptions = { stripHeaders: true, reflowColumns: true, enableOcr: true },
      onProgress,
    } = params;
    configurePdfWorker();

    if (!file && !resumeJob) {
      throw new Error('Either a PDF file or a saved ConversionJob is required.');
    }

    const startedAt = Date.now();
    const rawBuffer = resumeJob ? resumeJob.pdfBytes.slice(0) : await file!.arrayBuffer();
    const storedPdfBytes = rawBuffer.slice(0);
    const fileName = resumeJob ? resumeJob.fileName : file!.name;
    const fileSizeBytes = resumeJob ? resumeJob.fileSizeBytes : file!.size;
    const jobId = resumeJob ? resumeJob.id : `job-${startedAt}-${Math.random().toString(36).slice(2, 8)}`;

    const pdfLoadingTask = pdfjsLib.getDocument({ data: rawBuffer });
    const pdfDoc = await pdfLoadingTask.promise;
    const totalPages = pdfDoc.numPages;

    const rawPages: RawPageContent[] = resumeJob ? [...resumeJob.rawPages] : [];
    const inspections: PageInspectionResult[] = resumeJob ? [...resumeJob.inspections] : [];
    let nativePages = inspections.filter((i) => i.source === 'native').length;
    let ocrPages = inspections.filter((i) => i.source === 'ocr').length;
    const startPage = resumeJob ? resumeJob.completedPages + 1 : 1;
    let ocrWorkerReady: Worker | null = null;

    // Request Screen Wake Lock on mobile so long OCR jobs aren't interrupted by screen sleep
    let wakeLock: WakeLockSentinel | null = null;
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // Wake lock is optional and may be denied in background tabs
    }

    const saveCheckpoint = async (completedPages: number, status: 'running' | 'paused') => {
      await saveConversionJob({
        id: jobId,
        fileName,
        fileSizeBytes,
        totalPages,
        completedPages,
        ocrLanguages,
        presetId,
        category,
        cleanupOptions,
        rawPages,
        inspections,
        pdfBytes: storedPdfBytes.slice(0),
        status,
        updatedAt: Date.now(),
      });
    };

    const emit = (partial: Partial<ConversionProgress>) => {
      const elapsedMs = Date.now() - startedAt;
      const donePages = partial.currentPage ?? startPage - 1;
      const sessionDone = Math.max(0, donePages - (startPage - 1));
      const remaining = totalPages - donePages;
      const estimatedRemainingMs =
        sessionDone > 0 && remaining > 0
          ? Math.round((elapsedMs / sessionDone) * remaining)
          : null;

      onProgress({
        stage: 'inspecting',
        currentPage: donePages,
        totalPages,
        nativePages,
        ocrPages,
        ocrSubProgress: 0,
        elapsedMs,
        estimatedRemainingMs,
        statusText: 'Starting...',
        ...partial,
      });
    };

    try {
      for (let pageNum = startPage; pageNum <= totalPages; pageNum++) {
        if (this.cancelled) {
          await deleteConversionJob(jobId);
          emit({ stage: 'cancelled', currentPage: pageNum - 1, statusText: 'Conversion cancelled.' });
          return null;
        }

        await this.waitIfPaused(() => {
          saveCheckpoint(pageNum - 1, 'paused').catch(() => {});
          emit({
            stage: 'paused',
            currentPage: pageNum - 1,
            statusText: `Paused before page ${pageNum} of ${totalPages}`,
          });
        });

        if (this.cancelled) {
          await deleteConversionJob(jobId);
          emit({ stage: 'cancelled', currentPage: pageNum - 1, statusText: 'Conversion cancelled.' });
          return null;
        }

        emit({
          stage: 'inspecting',
          currentPage: pageNum - 1,
          statusText: `Inspecting page ${pageNum} of ${totalPages}...`,
        });

        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const textItems = textContent.items.filter((item): item is TextItem => 'str' in item);
        const nativeLines = groupTextItemsIntoLines(textItems, cleanupOptions.reflowColumns);
        const nativeTextLength = nativeLines.reduce((sum, l) => sum + l.text.replace(/\s+/g, '').length, 0);

        if (nativeTextLength >= MIN_NATIVE_CHARS_PER_PAGE || !cleanupOptions.enableOcr) {
          nativePages++;
          rawPages.push({
            pageNumber: pageNum,
            source: 'native',
            lines: nativeLines,
          });
          inspections.push({
            pageNumber: pageNum,
            source: 'native',
            charCount: nativeTextLength,
          });
          if (pageNum % 5 === 0 || pageNum === totalPages) {
            await saveCheckpoint(pageNum, 'running');
          }
          const snippet = nativeLines.map((l) => l.text).join(' ').slice(0, 140);
          emit({
            stage: 'inspecting',
            currentPage: pageNum,
            statusText: `Extracted native text from page ${pageNum}`,
            previewSnippet: snippet,
          });
        } else {
          // Scanned / image-only page: render at high DPI and run OCR in Web Worker
          emit({
            stage: 'ocr',
            currentPage: pageNum - 1,
            ocrSubProgress: 0.05,
            statusText: ocrWorkerReady
              ? `Rendering page ${pageNum} for OCR...`
              : `Loading OCR engine (${ocrLanguages.join(', ')})...`,
          });

          if (!ocrWorkerReady) {
            ocrWorkerReady = await this.ensureOcrWorker(ocrLanguages);
          }

          const baseViewport = page.getViewport({ scale: 1 });
          const safeScale =
            baseViewport.width * OCR_RENDER_SCALE > 2600
              ? 2600 / baseViewport.width
              : OCR_RENDER_SCALE;
          const viewport = page.getViewport({ scale: safeScale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Could not create canvas context for PDF rendering.');

          await page.render({ canvasContext: ctx, viewport }).promise;

          const ocrResult = await this.runOcrOnCanvas(ocrWorkerReady, pageNum, canvas, (sub) => {
            emit({
              stage: 'ocr',
              currentPage: pageNum - 1,
              ocrSubProgress: sub,
              statusText: `Running OCR on page ${pageNum} of ${totalPages} (${Math.round(sub * 100)}%)`,
            });
          });

          ocrPages++;
          const ocrLines: RawLine[] = ocrResult.text
            .split(/\r?\n/)
            .map((line) => ({ text: line }));

          rawPages.push({
            pageNumber: pageNum,
            source: 'ocr',
            lines: ocrLines,
          });
          inspections.push({
            pageNumber: pageNum,
            source: 'ocr',
            charCount: ocrResult.text.replace(/\s+/g, '').length,
            ocrConfidence: Math.round(ocrResult.confidence),
          });

          // Checkpoint after every OCR page so long jobs can resume if interrupted
          await saveCheckpoint(pageNum, 'running');

          emit({
            stage: 'ocr',
            currentPage: pageNum,
            ocrSubProgress: 1,
            statusText: `OCR complete for page ${pageNum}`,
            previewSnippet: ocrResult.text.trim().slice(0, 140),
          });
        }
      }

      if (this.cancelled) {
        await deleteConversionJob(jobId);
        emit({ stage: 'cancelled', currentPage: totalPages, statusText: 'Conversion cancelled.' });
        return null;
      }

      emit({
        stage: 'structuring',
        currentPage: totalPages,
        statusText: 'Normalizing paragraphs, detecting headings & cleaning headers...',
      });

      const { blocks, toc } = structurePages(rawPages, {
        stripHeaders: cleanupOptions.stripHeaders,
      });

      emit({
        stage: 'building',
        currentPage: totalPages,
        statusText: 'Saving structured book to local IndexedDB library...',
      });

      const cleanTitle = fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled Book';
      const now = Date.now();
      const inferredCategory: DocumentCategory =
        category ?? (totalPages > 40 ? 'manuals' : totalPages > 14 ? 'papers' : 'articles');
      const book: BookDocument = {
        id: `book-${now}-${Math.random().toString(36).slice(2, 8)}`,
        title: cleanTitle,
        fileName,
        fileSizeBytes,
        totalPages,
        category: inferredCategory,
        ocrLanguages,
        presetId,
        cleanupOptions,
        blocks,
        toc,
        inspections,
        readingProgress: 0,
        currentReaderPage: 1,
        originalPdfBytes: storedPdfBytes,
        createdAt: now,
        updatedAt: now,
      };

      await saveBook(book);
      await deleteConversionJob(jobId);

      emit({
        stage: 'done',
        currentPage: totalPages,
        statusText: `Book ready! ${blocks.length} blocks structured.`,
      });

      return book;
    } finally {
      this.cleanupWorker();
      await pdfDoc.destroy();
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    }
  }
}
