'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  List,
  Loader2,
  Type,
  X,
} from 'lucide-react';
import {
  BookBlock,
  BookDocument,
  PageSizePreset,
  ThemeMode,
  TypographyPreset,
} from '@/types/book';
import { BUILT_IN_PRESETS, PAGE_SIZE_DIMENSIONS } from '@/lib/presets';
import { exportBookToMobilePdf } from '@/lib/pdf-exporter';
import { isRtlBook, isRtlText } from '@/lib/rtl';

interface ReaderPreviewProps {
  book: BookDocument;
  onBack: () => void;
  onUpdatePreset: (presetId: string) => void;
  onUpdateReadingProgress: (currentReaderPage: number, readingProgress: number) => void;
}

function splitIntoSentences(text: string): string[] {
  const matches = text.match(/[^.!?؟]+[.!?؟]+(?:\s+|$)|[^.!?؟]+$/g);
  return matches ? matches.map((s) => s.trim()).filter(Boolean) : [text];
}

function paginateBlocksForMobile(blocks: BookBlock[], fontSizePx: number): BookBlock[][] {
  if (blocks.length === 0) return [[]];

  // Scale character budget inversely with font size (~1300 chars at 17px)
  const scale = Math.pow(17 / fontSizePx, 1.25);
  const maxCostPerPage = Math.max(600, Math.round(1300 * scale));

  const pages: BookBlock[][] = [];
  let currentPage: BookBlock[] = [];
  let currentCost = 0;

  const pushPage = () => {
    if (currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      currentCost = 0;
    }
  };

  for (const block of blocks) {
    const isChapterStart =
      block.type === 'heading' &&
      (block.level ?? 2) === 1 &&
      /^(?:chapter|chapitre|part|book|prologue|epilogue|appendix)\b/i.test(block.text.trim());
    const blockOverhead = block.type === 'heading' ? 140 : 80;
    const blockCost = block.text.length + blockOverhead;

    // Only start a fresh page for explicit chapter headings when current page is >55% full
    if (isChapterStart && currentPage.length > 0 && currentCost > maxCostPerPage * 0.55) {
      pushPage();
      currentPage.push(block);
      currentCost = blockCost;
      continue;
    }

    if (currentPage.length === 0 || currentCost + blockCost <= maxCostPerPage) {
      currentPage.push(block);
      currentCost += blockCost;
      continue;
    }

    // If a paragraph overflows the remaining space, fill the page sentence-by-sentence
    const remainingBudget = maxCostPerPage - currentCost - blockOverhead;
    if (block.type === 'paragraph' && remainingBudget >= 180) {
      const sentences = splitIntoSentences(block.text);
      let firstHalf = '';
      let splitIdx = 0;

      for (let i = 0; i < sentences.length; i++) {
        const candidate = firstHalf ? `${firstHalf} ${sentences[i]}` : sentences[i];
        if (candidate.length <= remainingBudget) {
          firstHalf = candidate;
          splitIdx = i + 1;
        } else {
          break;
        }
      }

      if (firstHalf && splitIdx > 0 && splitIdx < sentences.length) {
        currentPage.push({ ...block, text: firstHalf });
        pushPage();
        const secondHalf = sentences.slice(splitIdx).join(' ');
        currentPage.push({
          ...block,
          id: `${block.id}-cont`,
          text: secondHalf,
        });
        currentCost = secondHalf.length + blockOverhead;
        continue;
      }
    }

    pushPage();
    currentPage.push(block);
    currentCost = blockCost;
  }

  pushPage();
  return pages;
}

export function ReaderPreview({
  book,
  onBack,
  onUpdatePreset,
  onUpdateReadingProgress,
}: ReaderPreviewProps) {
  const basePreset = useMemo(
    () => BUILT_IN_PRESETS.find((p) => p.id === book.presetId) || BUILT_IN_PRESETS[0],
    [book.presetId]
  );

  const [preset, setPreset] = useState<TypographyPreset>(basePreset);
  const [fontSizePx, setFontSizePx] = useState<number>(17);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [activeTab, setActiveTab] = useState<'mobile' | 'original'>('mobile');

  // Paginate blocks into mobile reading pages based on character budget & chapter breaks
  const mobilePages = useMemo<BookBlock[][]>(
    () => paginateBlocksForMobile(book.blocks, fontSizePx),
    [book.blocks, fontSizePx]
  );

  const totalReaderPages = mobilePages.length;
  const [currentPage, setCurrentPage] = useState<number>(() =>
    Math.max(1, Math.min(book.currentReaderPage ?? 1, totalReaderPages))
  );

  useEffect(() => {
    setCurrentPage((p) => Math.max(1, Math.min(p, totalReaderPages)));
  }, [totalReaderPages]);

  const [isExporting, setIsExporting] = useState(false);
  const [isRenderingOriginal, setIsRenderingOriginal] = useState(false);
  const [turnDirection, setTurnDirection] = useState<'next' | 'prev' | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; lockedAxis: 'x' | 'y' | null } | null>(null);

  useEffect(() => {
    setPreset(basePreset);
  }, [basePreset]);

  const readingPct = Math.round((currentPage / Math.max(1, totalReaderPages)) * 100);

  const goToPage = (nextPage: number, explicitDir?: 'next' | 'prev') => {
    const clamped = Math.max(1, Math.min(nextPage, totalReaderPages));
    if (clamped === currentPage) return;
    setTurnDirection(explicitDir ?? (clamped > currentPage ? 'next' : 'prev'));
    setCurrentPage(clamped);
    const pct = Math.round((clamped / Math.max(1, totalReaderPages)) * 100);
    onUpdateReadingProgress(clamped, pct);
  };

  // Clear animation state after transition
  useEffect(() => {
    if (!turnDirection) return;
    const timer = window.setTimeout(() => setTurnDirection(null), 340);
    return () => window.clearTimeout(timer);
  }, [turnDirection, currentPage]);

  // Keyboard arrow navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'mobile') return;
      if (e.key === 'ArrowRight') {
        goToPage(bookIsRtl ? currentPage - 1 : currentPage + 1, bookIsRtl ? 'prev' : 'next');
      } else if (e.key === 'ArrowLeft') {
        goToPage(bookIsRtl ? currentPage + 1 : currentPage - 1, bookIsRtl ? 'next' : 'prev');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const currentBlocks = mobilePages[currentPage - 1] ?? [];
  const currentSourcePage = currentBlocks[0]?.sourcePage ?? 1;
  const bookIsRtl = useMemo(() => isRtlBook(book), [book]);

  // Render original PDF page when Original PDF tab is active
  useEffect(() => {
    if (activeTab !== 'original' || !book.originalPdfBytes || !originalCanvasRef.current) return;

    let cancelled = false;
    const renderOriginal = async () => {
      setIsRenderingOriginal(true);
      try {
        if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        }
        const copy = book.originalPdfBytes!.slice(0);
        const pdf = await pdfjsLib.getDocument({ data: copy }).promise;
        const safePage = Math.max(1, Math.min(currentSourcePage, pdf.numPages));
        const page = await pdf.getPage(safePage);
        if (cancelled) {
          await pdf.destroy();
          return;
        }
        const viewport = page.getViewport({ scale: 1.4 });
        const canvas = originalCanvasRef.current;
        if (canvas) {
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport }).promise;
          }
        }
        await pdf.destroy();
      } catch (err) {
        console.error('Failed to render original PDF page:', err);
      } finally {
        if (!cancelled) setIsRenderingOriginal(false);
      }
    };

    renderOriginal();
    return () => {
      cancelled = true;
    };
  }, [activeTab, currentSourcePage, book.originalPdfBytes]);

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      const pdfBytes = await exportBookToMobilePdf(book, {
        ...preset,
        fontSize: Math.round((fontSizePx / 1.4) * 10) / 10,
      });
      const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${book.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}-mobile.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const jumpToBlock = (blockId: string) => {
    const pageIdx = mobilePages.findIndex((page) => page.some((b) => b.id === blockId));
    if (pageIdx !== -1) {
      goToPage(pageIdx + 1);
    }
    setShowToc(false);
    setActiveTab('mobile');
  };

  const canvasBg =
    preset.theme === 'sepia'
      ? 'bg-[#FBF5E9] text-[#3E2F1C]'
      : preset.theme === 'dark'
        ? 'bg-[#141314] text-[#E5E2E2]'
        : 'bg-[#FCF8F8] text-[#1C1B1C]';

  const pageCardSurface =
    preset.theme === 'sepia'
      ? 'border-[#D8C7AE]/70 bg-[#FDF9F0]'
      : preset.theme === 'dark'
        ? 'border-[#59413E]/60 bg-[#1C1B1C]'
        : 'border-[#E1BFBB]/60 bg-white/80';

  const fontClass =
    preset.fontFamily === 'serif'
      ? 'font-serif'
      : preset.fontFamily === 'mono'
        ? 'font-mono'
        : 'font-[family-name:var(--font-instrument-sans)]';

  const remainingWords = mobilePages
    .slice(currentPage - 1)
    .flat()
    .reduce((sum, b) => sum + b.text.split(/\s+/).length, 0);
  const minsLeft = Math.max(1, Math.round(remainingWords / 220));

  return (
    <div className={`mx-auto flex min-h-screen w-full max-w-[440px] flex-col justify-between ${canvasBg}`}>
      {/* Reader Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-4 py-3 text-[#1C1B1C]">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to library"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white text-[#1C1B1C] transition-colors hover:bg-[#F7F3F3]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-[family-name:var(--font-space-grotesk)] text-base font-semibold text-[#1C1B1C]">
              {book.title}
            </span>
            <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
              Page {currentPage} · {minsLeft} min left
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowDrawer((v) => !v)}
          aria-label="Reader display settings"
          aria-expanded={showDrawer}
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] transition-colors ${
            showDrawer
              ? 'border-[#760009] bg-[#FEDAD6]/50 text-[#760009]'
              : 'border-[#E1BFBB] bg-white text-[#1C1B1C] hover:bg-[#F7F3F3]'
          }`}
        >
          <Type className="h-5 w-5" />
        </button>
      </header>

      {/* Collapsible Typography Controls Drawer */}
      {showDrawer && (
        <div className="flex flex-col gap-3 border-b-[1.5px] border-[#E1BFBB] bg-[#F7F3F3] px-4 py-3 text-[#1C1B1C]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#1C1B1C]">Text Size</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFontSizePx((s) => Math.max(14, s - 1))}
                className="rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1B1C]"
              >
                A-
              </button>
              <span className="w-10 text-center font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
                {fontSizePx}px
              </span>
              <button
                type="button"
                onClick={() => setFontSizePx((s) => Math.min(22, s + 1))}
                className="rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1B1C]"
              >
                A+
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white p-0.5">
              {(['light', 'sepia', 'dark'] as ThemeMode[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPreset((p) => ({ ...p, theme: t }))}
                  className={`rounded-[6px] px-2.5 py-1 text-xs font-semibold capitalize ${
                    preset.theme === t ? 'bg-[#760009] text-white' : 'text-[#59413E]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white p-0.5">
              {(['sans', 'serif'] as const).map((ff) => (
                <button
                  key={ff}
                  type="button"
                  onClick={() => setPreset((p) => ({ ...p, fontFamily: ff }))}
                  className={`rounded-[6px] px-2.5 py-1 text-xs font-semibold capitalize ${
                    preset.fontFamily === ff ? 'bg-[#006A63] text-white' : 'text-[#59413E]'
                  }`}
                >
                  {ff}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <select
              value={preset.pageSize}
              onChange={(e) =>
                setPreset((p) => ({ ...p, pageSize: e.target.value as PageSizePreset }))
              }
              aria-label="Export page size"
              className="rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1B1C]"
            >
              {Object.entries(PAGE_SIZE_DIMENSIONS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowToc((v) => !v)}
                className="inline-flex items-center gap-1 rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1B1C]"
              >
                <List className="h-3.5 w-3.5" />
                TOC ({book.toc.length})
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#760009] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:opacity-50"
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Export PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOC Drawer */}
      {showToc && (
        <div className="border-b-[1.5px] border-[#E1BFBB] bg-white px-4 py-3 text-[#1C1B1C]">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-[family-name:var(--font-space-grotesk)] text-sm font-semibold">
              Table of Contents
            </span>
            <button
              type="button"
              onClick={() => setShowToc(false)}
              className="rounded p-1 text-[#59413E] hover:bg-[#F7F3F3]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {book.toc.length === 0 ? (
            <p className="text-xs text-[#59413E]">No headings detected in this document.</p>
          ) : (
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {book.toc.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    dir={isRtlText(entry.title) ? 'rtl' : 'ltr'}
                    onClick={() => jumpToBlock(entry.id)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-start text-xs hover:bg-[#F7F3F3]"
                  >
                    <span className="truncate font-medium">{entry.title}</span>
                    <span className="ml-2 shrink-0 font-[family-name:var(--font-space-mono)] text-[11px] text-[#006A63]">
                      p.{entry.sourcePage}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Main Reading Canvas */}
      <main className="flex flex-1 flex-col gap-5 px-4 py-5">
        {/* View Switcher: Mobile View vs Original PDF */}
        <div
          role="tablist"
          aria-label="Document modes"
          className="grid grid-cols-2 gap-1 rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-[#F1EDED] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'mobile'}
            onClick={() => setActiveTab('mobile')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[6px] px-3 py-2 text-sm font-semibold transition-colors ${
              activeTab === 'mobile'
                ? 'border border-[#E1BFBB] bg-white text-[#760009]'
                : 'text-[#59413E] hover:text-[#1C1B1C]'
            }`}
          >
            <FileText className="h-4 w-4" />
            Mobile View
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'original'}
            onClick={() => setActiveTab('original')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[6px] px-3 py-2 text-sm font-semibold transition-colors ${
              activeTab === 'original'
                ? 'border border-[#E1BFBB] bg-white text-[#760009]'
                : 'text-[#59413E] hover:text-[#1C1B1C]'
            }`}
          >
            <FileText className="h-4 w-4" />
            Original PDF
          </button>
        </div>

        {/* Mobile Reflowed Reading Panel */}
        {activeTab === 'mobile' ? (
          <article
            key={currentPage}
            dir={bookIsRtl ? 'rtl' : 'ltr'}
            onTouchStart={(e) => {
              const t = e.touches[0];
              touchStartRef.current = { x: t.clientX, y: t.clientY, lockedAxis: null };
              setDragOffsetX(0);
            }}
            onTouchMove={(e) => {
              const start = touchStartRef.current;
              if (!start) return;
              const t = e.touches[0];
              const dx = t.clientX - start.x;
              const dy = t.clientY - start.y;

              if (!start.lockedAxis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
                start.lockedAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
              }
              if (start.lockedAxis === 'x') {
                setDragOffsetX(Math.max(-90, Math.min(90, dx * 0.45)));
              }
            }}
            onTouchEnd={(e) => {
              const start = touchStartRef.current;
              touchStartRef.current = null;
              setDragOffsetX(0);
              if (!start || start.lockedAxis !== 'x') return;

              const dx = e.changedTouches[0].clientX - start.x;
              if (Math.abs(dx) < 46) return;

              const swipedLeft = dx < 0;
              const forward = bookIsRtl ? !swipedLeft : swipedLeft;
              if (forward && currentPage < totalReaderPages) {
                goToPage(currentPage + 1, 'next');
              } else if (!forward && currentPage > 1) {
                goToPage(currentPage - 1, 'prev');
              }
            }}
            style={
              dragOffsetX !== 0
                ? {
                    transform: `perspective(1400px) rotateY(${dragOffsetX * 0.12}deg) translateX(${dragOffsetX}px)`,
                    transition: 'none',
                  }
                : undefined
            }
            className={`flex max-w-prose touch-pan-y select-text flex-col gap-4 rounded-[14px] border p-4 shadow-sm ${pageCardSurface} ${fontClass} ${
              turnDirection === 'next'
                ? 'animate-book-next'
                : turnDirection === 'prev'
                  ? 'animate-book-prev'
                  : ''
            }`}
          >
            <header className="flex flex-col gap-1.5">
              <span
                dir="ltr"
                className="font-[family-name:var(--font-space-mono)] text-xs text-[#006A63]"
              >
                PAGE {currentPage} · SOURCE P.{currentSourcePage}
              </span>
              {currentPage === 1 && currentBlocks[0]?.type !== 'heading' && (
                <h1 className="font-[family-name:var(--font-space-grotesk)] text-[24px] font-bold leading-[30px] tracking-tight">
                  {book.title}
                </h1>
              )}
            </header>

            {currentBlocks.length === 0 ? (
              <p className="text-[15px] opacity-70">
                No readable text was extracted from this PDF.
              </p>
            ) : (
              currentBlocks.map((block) =>
                block.type === 'heading' ? (
                  <h2
                    key={block.id}
                    dir={isRtlText(block.text) ? 'rtl' : 'ltr'}
                    className="pt-2 font-[family-name:var(--font-space-grotesk)] text-[22px] font-bold leading-[28px] tracking-tight"
                  >
                    {block.text}
                  </h2>
                ) : (
                  <p
                    key={block.id}
                    dir={isRtlText(block.text) ? 'rtl' : 'ltr'}
                    style={{ fontSize: `${fontSizePx}px`, lineHeight: preset.lineHeight }}
                  >
                    {block.text}
                  </p>
                )
              )
            )}
          </article>
        ) : (
          /* Original PDF Comparison Panel */
          <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-[14px] border-[1.5px] border-[#E1BFBB] bg-white p-4 text-[#1C1B1C]">
              <div className="flex items-center justify-between">
                <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E]">
                  Original Scan · Page {currentSourcePage} of {book.totalPages}
                </span>
                <span className="text-xs font-semibold text-[#760009]">Source PDF</span>
              </div>

              {book.originalPdfBytes ? (
                <div className="relative flex min-h-[260px] items-start justify-center overflow-auto rounded-[10px] border border-[#E1BFBB] bg-[#F7F3F3] p-2">
                  {isRenderingOriginal && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/60">
                      <Loader2 className="h-6 w-6 animate-spin text-[#760009]" />
                    </div>
                  )}
                  <canvas ref={originalCanvasRef} className="max-w-full rounded shadow-sm" />
                </div>
              ) : (
                <p className="text-[13px] text-[#59413E]">
                  Original PDF bytes were not cached for this book.
                </p>
              )}

              <p className="text-[13px] text-[#59413E]">
                Switch back to Mobile View for reflowed {fontSizePx}px single-column reading.
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Sticky Bottom Reader Scrubber */}
      <footer className="sticky bottom-0 z-20 flex flex-col gap-2 border-t-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-4 py-3 text-[#1C1B1C]">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
            aria-label="Previous page"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white text-[#1C1B1C] transition-colors hover:bg-[#F7F3F3] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex flex-1 flex-col items-center gap-1.5">
            <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
              Page {currentPage} of {totalReaderPages} · {readingPct}%
            </span>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EBE7E7]">
              <div
                className="h-full rounded-full bg-[#006A63] transition-all duration-200"
                style={{ width: `${readingPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={currentPage >= totalReaderPages}
            onClick={() => goToPage(currentPage + 1)}
            aria-label="Next page"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white text-[#1C1B1C] transition-colors hover:bg-[#F7F3F3] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </footer>
    </div>
  );
}
