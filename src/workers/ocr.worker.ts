/// <reference lib="webworker" />

import { createWorker, Worker as TesseractWorker } from 'tesseract.js';
import type { OcrLanguage } from '@/types/book';

export type OcrWorkerInMessage =
  | { type: 'init'; languages: OcrLanguage[] }
  | { type: 'recognize'; pageNumber: number; width: number; height: number; buffer: ArrayBuffer }
  | { type: 'terminate' };

export type OcrWorkerOutMessage =
  | { type: 'ready' }
  | { type: 'progress'; pageNumber: number; progress: number; status: string }
  | { type: 'result'; pageNumber: number; text: string; confidence: number }
  | { type: 'error'; message: string };

let tessWorker: TesseractWorker | null = null;
let currentLangKey = '';
let activePageNumber = 0;

/**
 * Applies fast grayscale + contrast normalization in-place on RGBA pixel data
 * to improve OCR accuracy on scanned, low-contrast, or yellowed pages.
 */
function preprocessImageData(data: Uint8ClampedArray): void {
  let min = 255;
  let max = 0;

  // First pass: convert to luminance & find min/max for contrast stretch
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    if (lum < min) min = lum;
    if (lum > max) max = lum;
    data[i] = lum;
    data[i + 1] = lum;
    data[i + 2] = lum;
  }

  const range = max - min;
  if (range < 20) return;

  const scale = 255 / range;
  for (let i = 0; i < data.length; i += 4) {
    let stretched = (data[i] - min) * scale;
    // Mild S-curve boost around midtones for crisp text edges
    if (stretched < 128) {
      stretched = Math.max(0, stretched * 0.9);
    } else {
      stretched = Math.min(255, 255 - (255 - stretched) * 0.9);
    }
    data[i] = stretched;
    data[i + 1] = stretched;
    data[i + 2] = stretched;
  }
}

async function ensureWorker(languages: OcrLanguage[]): Promise<TesseractWorker> {
  const langKey = (languages.length > 0 ? languages : ['eng']).join('+');
  if (tessWorker && currentLangKey === langKey) {
    return tessWorker;
  }
  if (tessWorker) {
    await tessWorker.terminate();
    tessWorker = null;
  }

  tessWorker = await createWorker(langKey, 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        self.postMessage({
          type: 'progress',
          pageNumber: activePageNumber,
          progress: m.progress,
          status: m.status,
        } satisfies OcrWorkerOutMessage);
      }
    },
  });

  currentLangKey = langKey;
  return tessWorker;
}

self.onmessage = async (event: MessageEvent<OcrWorkerInMessage>) => {
  const msg = event.data;

  try {
    if (msg.type === 'init') {
      await ensureWorker(msg.languages);
      self.postMessage({ type: 'ready' } satisfies OcrWorkerOutMessage);
      return;
    }

    if (msg.type === 'recognize') {
      if (!tessWorker) {
        await ensureWorker(['eng']);
      }
      activePageNumber = msg.pageNumber;

      const pixels = new Uint8ClampedArray(msg.buffer);
      preprocessImageData(pixels);

      const canvas = new OffscreenCanvas(msg.width, msg.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Failed to create OffscreenCanvas 2D context in OCR worker.');
      }

      const imageData = new ImageData(pixels, msg.width, msg.height);
      ctx.putImageData(imageData, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/png' });

      const result = await tessWorker!.recognize(blob);
      self.postMessage({
        type: 'result',
        pageNumber: msg.pageNumber,
        text: result.data.text || '',
        confidence: result.data.confidence ?? 0,
      } satisfies OcrWorkerOutMessage);
      return;
    }

    if (msg.type === 'terminate') {
      if (tessWorker) {
        await tessWorker.terminate();
        tessWorker = null;
        currentLangKey = '';
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown OCR worker error';
    self.postMessage({ type: 'error', message } satisfies OcrWorkerOutMessage);
  }
};
