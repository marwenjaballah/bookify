'use client';

import { useState } from 'react';
import { BookOpen, Download, FileUp, Loader2, Trash2 } from 'lucide-react';
import { BookDocument, DocumentCategory } from '@/types/book';
import { BUILT_IN_PRESETS } from '@/lib/presets';
import { exportBookToMobilePdf } from '@/lib/pdf-exporter';
import { PwaRegistrar } from './PwaRegistrar';

interface LibraryViewProps {
  books: BookDocument[];
  onOpenBook: (book: BookDocument) => void;
  onDeleteBook: (id: string) => void;
  onImportPdf: () => void;
}

type FilterType = 'all' | DocumentCategory;

const FILTER_TABS: { id: FilterType; label: string }[] = [
  { id: 'all', label: 'All PDFs' },
  { id: 'articles', label: 'Articles' },
  { id: 'papers', label: 'Papers' },
  { id: 'manuals', label: 'Manuals' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCategory(cat?: DocumentCategory): string {
  if (cat === 'papers') return 'Papers';
  if (cat === 'manuals') return 'Manuals';
  return 'Articles';
}

function estimateMinutesLeft(book: BookDocument): number {
  const words = book.blocks.reduce((sum, b) => sum + b.text.split(/\s+/).length, 0);
  const progress = (book.readingProgress ?? 0) / 100;
  const remainingWords = words * (1 - progress);
  return Math.max(1, Math.round(remainingWords / 220));
}

export function LibraryView({
  books,
  onOpenBook,
  onDeleteBook,
  onImportPdf,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<FilterType>('all');
  const [exportingId, setExportingId] = useState<string | null>(null);

  const featuredBook = books[0] ?? null;
  const filteredBooks =
    filter === 'all'
      ? books
      : books.filter((b) => (b.category ?? 'articles') === filter);

  const handleQuickExport = async (e: React.MouseEvent, book: BookDocument) => {
    e.stopPropagation();
    setExportingId(book.id);
    try {
      const preset = BUILT_IN_PRESETS.find((p) => p.id === book.presetId) || BUILT_IN_PRESETS[0];
      const bytes = await exportBookToMobilePdf(book, preset);
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${book.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}-mobile.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportingId(null);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[440px] flex-col justify-between bg-[#FCF8F8]">
      {/* Sticky Top App Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-4 py-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-6 w-6 text-[#760009]" />
          <span className="font-[family-name:var(--font-space-grotesk)] text-[20px] font-semibold tracking-tight text-[#1C1B1C]">
            Bookify
          </span>
        </div>
        <PwaRegistrar />
      </header>

      {/* Main Scrollable Content */}
      <main className="flex flex-1 flex-col gap-6 px-4 py-5">
        {/* Hero Continue Reading Section */}
        <section aria-labelledby="continue-heading" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h1
              id="continue-heading"
              className="font-[family-name:var(--font-space-grotesk)] text-[24px] font-bold tracking-tight text-[#1C1B1C]"
            >
              Reading Shelf
            </h1>
            <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
              {books.length} {books.length === 1 ? 'PDF' : 'PDFs'}
            </span>
          </div>

          {featuredBook ? (
            <article className="flex w-full flex-col gap-4 rounded-[14px] border-[1.5px] border-[#8D706D] bg-white p-5">
              <header className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#760009]">
                    Currently reading
                  </span>
                  <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#006A63] tabular-nums">
                    {featuredBook.readingProgress ?? 0}% read
                  </span>
                </div>
                <h2 className="font-[family-name:var(--font-space-grotesk)] text-[18px] font-semibold text-[#1C1B1C]">
                  {featuredBook.title}
                </h2>
                <p className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
                  Page {featuredBook.currentReaderPage ?? 1} · {estimateMinutesLeft(featuredBook)} min
                  left · {featuredBook.totalPages} pp
                </p>
              </header>

              <div
                className="h-2 w-full overflow-hidden rounded-full bg-[#EBE7E7]"
                role="progressbar"
                aria-valuenow={featuredBook.readingProgress ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-[#006A63] transition-all duration-300"
                  style={{ width: `${Math.max(4, featuredBook.readingProgress ?? 0)}%` }}
                />
              </div>

              <footer className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[13px] text-[#59413E]">
                  Reflowed · 17px
                </span>
                <button
                  type="button"
                  onClick={() => onOpenBook(featuredBook)}
                  className="inline-flex items-center justify-center gap-2 rounded-[10px] bg-[#760009] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B]"
                >
                  Continue Reading
                </button>
              </footer>
            </article>
          ) : (
            <article className="flex w-full flex-col gap-3 rounded-[14px] border-[1.5px] border-dashed border-[#8D706D] bg-white p-5 text-center">
              <p className="font-[family-name:var(--font-space-grotesk)] text-base font-semibold text-[#1C1B1C]">
                No books on your shelf yet
              </p>
              <p className="text-[13px] text-[#59413E]">
                Import any scanned or digital PDF to reflow it for comfortable mobile reading — 100%
                offline in your browser.
              </p>
              <button
                type="button"
                onClick={onImportPdf}
                className="mx-auto mt-1 inline-flex items-center justify-center gap-2 rounded-[10px] bg-[#760009] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B]"
              >
                <FileUp className="h-4 w-4" />
                Import Your First PDF
              </button>
            </article>
          )}
        </section>

        {/* Categorized Library Section */}
        <section aria-labelledby="library-heading" className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2
              id="library-heading"
              className="font-[family-name:var(--font-space-grotesk)] text-[18px] font-semibold text-[#1C1B1C]"
            >
              All Documents
            </h2>
            <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
              {filteredBooks.length} {filteredBooks.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {/* Category Filter Chips */}
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1"
            role="group"
            aria-label="Filter documents by type"
          >
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(tab.id)}
                  className={`shrink-0 inline-flex items-center rounded-full border-[1.5px] px-4 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#760009] bg-[#760009] text-white'
                      : 'border-[#E1BFBB] bg-white text-[#1C1B1C] hover:border-[#8D706D]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Document Cards Grid */}
          <div className="grid grid-cols-1 gap-3">
            {filteredBooks.map((book) => {
              const pct = book.readingProgress ?? 0;
              const circumference = 88;
              const dashOffset = circumference - (pct / 100) * circumference;

              return (
                <div
                  key={book.id}
                  onClick={() => onOpenBook(book)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onOpenBook(book);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-[#E1BFBB] bg-white p-4 transition-colors hover:border-[#8D706D]"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <h3 className="truncate font-[family-name:var(--font-space-grotesk)] text-base font-semibold text-[#1C1B1C]">
                      {book.title}
                    </h3>
                    <p className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
                      {formatCategory(book.category)} · {book.totalPages} pp ·{' '}
                      {formatBytes(book.fileSizeBytes)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                      <circle cx="18" cy="18" r="14" fill="none" stroke="#EBE7E7" strokeWidth="3" />
                      <circle
                        cx="18"
                        cy="18"
                        r="14"
                        fill="none"
                        stroke="#006A63"
                        strokeWidth="3"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="w-8 font-[family-name:var(--font-space-mono)] text-xs text-[#006A63] tabular-nums">
                      {pct}%
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleQuickExport(e, book)}
                      disabled={exportingId === book.id}
                      aria-label="Export mobile PDF"
                      className="rounded-lg p-1.5 text-[#59413E] hover:bg-[#F7F3F3] hover:text-[#1C1B1C]"
                    >
                      {exportingId === book.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBook(book.id);
                      }}
                      aria-label="Delete book"
                      className="rounded-lg p-1.5 text-[#59413E] hover:bg-[#FEDAD6] hover:text-[#760009]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 border-t-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-4 py-3">
        <button
          type="button"
          onClick={onImportPdf}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#760009] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B]"
        >
          <FileUp className="h-4 w-4" />
          Import PDF
        </button>
      </footer>
    </div>
  );
}
