'use client';

import { useRef, useState } from 'react';
import {
  ArrowLeft,
  CloudUpload,
  Download,
  FileText,
  Loader2,
  Pause,
  Play,
  X,
  XCircle,
} from 'lucide-react';
import {
  ActiveConversionTask,
  BookDocument,
  CleanupOptions,
  DocumentCategory,
  OcrLanguage,
  PageSizePreset,
  ThemeMode,
} from '@/types/book';
import { BUILT_IN_PRESETS, OCR_LANGUAGES, PAGE_SIZE_DIMENSIONS } from '@/lib/presets';
import { exportBookToMobilePdf } from '@/lib/pdf-exporter';

interface TransformFlowProps {
  onBack: () => void;
  onEnqueueFiles: (params: {
    files: File[];
    ocrLanguages: OcrLanguage[];
    presetId: string;
    category?: DocumentCategory;
    cleanupOptions: CleanupOptions;
    openReaderAfter: boolean;
  }) => void;
  tasks: ActiveConversionTask[];
  onPauseTask: (taskId: string) => void;
  onResumeTask: (taskId: string) => void;
  onCancelTask: (taskId: string) => void;
  onRunInBackground: () => void;
  convertedBook: BookDocument | null;
  onOpenReader: (book: BookDocument) => void;
}

type DocPresetChip = 'auto' | DocumentCategory;

const DOC_PRESET_CHIPS: { id: DocPresetChip; label: string }[] = [
  { id: 'auto', label: 'Auto-Detect' },
  { id: 'articles', label: 'Article' },
  { id: 'papers', label: 'Academic Paper' },
  { id: 'manuals', label: 'Manual' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TransformFlow({
  onBack,
  onEnqueueFiles,
  tasks,
  onPauseTask,
  onResumeTask,
  onCancelTask,
  onRunInBackground,
  convertedBook,
  onOpenReader,
}: TransformFlowProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const [docPreset, setDocPreset] = useState<DocPresetChip>('auto');
  const [typographyPresetId, setTypographyPresetId] = useState<string>('classic-serif');
  const [ocrLanguages, setOcrLanguages] = useState<OcrLanguage[]>(['eng']);
  const [cleanup, setCleanup] = useState<CleanupOptions>({
    stripHeaders: true,
    reflowColumns: true,
    enableOcr: true,
  });

  const [exportTheme, setExportTheme] = useState<ThemeMode>('light');
  const [exportPageSize, setExportPageSize] = useState<PageSizePreset>('phone');
  const [isExporting, setIsExporting] = useState(false);

  const isConverting = tasks.length > 0;

  const handleFiles = (fileList: FileList | null | undefined) => {
    setFileError(null);
    if (!fileList || fileList.length === 0) return;
    const valid: File[] = [];
    for (const file of Array.from(fileList)) {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        valid.push(file);
      }
    }
    if (valid.length === 0) {
      setFileError('Please select valid PDF files (.pdf).');
      return;
    }
    setSelectedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const merged = [...prev];
      for (const f of valid) {
        if (!existingNames.has(`${f.name}:${f.size}`)) {
          merged.push(f);
        }
      }
      return merged;
    });
    setStep(2);
  };

  const removeFile = (idx: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleLang = (code: OcrLanguage) => {
    setOcrLanguages((prev) =>
      prev.includes(code) ? (prev.length > 1 ? prev.filter((c) => c !== code) : prev) : [...prev, code]
    );
  };

  const triggerConversion = (openReaderAfter: boolean) => {
    if (selectedFiles.length === 0) {
      setStep(1);
      setFileError('Choose at least one PDF file first.');
      return;
    }
    onEnqueueFiles({
      files: selectedFiles,
      ocrLanguages,
      presetId: typographyPresetId,
      category: docPreset === 'auto' ? undefined : docPreset,
      cleanupOptions: cleanup,
      openReaderAfter: openReaderAfter && selectedFiles.length === 1,
    });
    setSelectedFiles([]);
  };

  const handleDownloadMobilePdf = async () => {
    if (!convertedBook) {
      triggerConversion(false);
      return;
    }
    setIsExporting(true);
    try {
      const basePreset =
        BUILT_IN_PRESETS.find((p) => p.id === typographyPresetId) || BUILT_IN_PRESETS[0];
      const pdfBytes = await exportBookToMobilePdf(convertedBook, {
        ...basePreset,
        theme: exportTheme,
        pageSize: exportPageSize,
      });
      const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${convertedBook.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}-mobile.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const totalSelectedBytes = selectedFiles.reduce((s, f) => s + f.size, 0);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[440px] flex-col justify-between bg-[#FCF8F8]">
      {/* Contextual Task Flow Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to library"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-white text-[#1C1B1C] transition-colors hover:bg-[#F7F3F3]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-[family-name:var(--font-space-grotesk)] text-[18px] font-semibold text-[#1C1B1C]">
            Transform PDF
          </h1>
        </div>
        <span className="shrink-0 font-[family-name:var(--font-space-mono)] text-xs text-[#006A63] tabular-nums">
          Step {step} of 3
        </span>
      </header>

      {/* Main Wizard Content */}
      <main className="flex flex-1 flex-col gap-5 px-4 py-5">
        {/* 3-Step Horizontal Switcher */}
        <div
          role="tablist"
          aria-label="Conversion steps"
          className="grid grid-cols-3 gap-1 rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-[#F1EDED] p-1"
        >
          {[
            { num: 1 as const, label: '1. File' },
            { num: 2 as const, label: '2. Reflow' },
            { num: 3 as const, label: '3. Export' },
          ].map((tab) => {
            const active = step === tab.num;
            return (
              <button
                key={tab.num}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStep(tab.num)}
                className={`rounded-[6px] px-2 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border border-[#E1BFBB] bg-white text-[#760009]'
                    : 'text-[#59413E] hover:text-[#1C1B1C]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Selected Source PDFs Summary */}
        {selectedFiles.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[#59413E]">
                {selectedFiles.length} {selectedFiles.length === 1 ? 'PDF selected' : 'PDFs selected'}
              </span>
              <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#006A63] tabular-nums">
                {formatBytes(totalSelectedBytes)}
              </span>
            </div>
            {selectedFiles.map((file, idx) => (
              <article
                key={`${file.name}-${file.size}`}
                className="flex w-full items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-[#E1BFBB] bg-white p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FEDAD6] text-[#760009]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <h2 className="truncate font-[family-name:var(--font-space-grotesk)] text-sm font-semibold text-[#1C1B1C]">
                      {file.name.replace(/\.pdf$/i, '')}
                    </h2>
                    <p className="font-[family-name:var(--font-space-mono)] text-[11px] text-[#59413E] tabular-nums">
                      {formatBytes(file.size)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  aria-label="Remove file"
                  className="rounded-lg p-1 text-[#59413E] hover:bg-[#FEDAD6]/50 hover:text-[#760009]"
                >
                  <X className="h-4 w-4" />
                </button>
              </article>
            ))}
          </div>
        )}

        {/* Live Multi-Book Conversion Progress Card */}
        {isConverting && (
          <section className="flex flex-col gap-3 rounded-[14px] border-[1.5px] border-[#8D706D] bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#760009]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                CONVERTING ({tasks.filter((t) => t.status !== 'queued').length}/3 active)
              </span>
              <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#006A63] tabular-nums">
                {tasks.length} {tasks.length === 1 ? 'book' : 'books'}
              </span>
            </div>

            <div className="flex flex-col gap-3 divide-y divide-[#EBE7E7]">
              {tasks.map((task, idx) => {
                const { progress } = task;
                const pct =
                  progress.totalPages > 0
                    ? Math.min(
                        100,
                        Math.round(
                          ((progress.currentPage +
                            (progress.stage === 'ocr' ? progress.ocrSubProgress : 0)) /
                            progress.totalPages) *
                            100
                        )
                      )
                    : 0;
                return (
                  <div key={task.id} className={idx > 0 ? 'pt-3' : ''}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-[family-name:var(--font-space-grotesk)] text-xs font-semibold text-[#1C1B1C]">
                        {task.fileName.replace(/\.pdf$/i, '')}
                      </span>
                      <span className="shrink-0 font-[family-name:var(--font-space-mono)] text-[11px] text-[#006A63] tabular-nums">
                        {task.status === 'queued'
                          ? 'Queued'
                          : `Page ${progress.currentPage}/${progress.totalPages || '?'} · ${pct}%`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EBE7E7]">
                      <div
                        className="h-full rounded-full bg-[#006A63] transition-all duration-300"
                        style={{ width: `${task.status === 'queued' ? 0 : pct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-[#59413E]">
                        {task.status === 'queued' ? 'Waiting for free slot (max 3)...' : progress.statusText}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        {task.status !== 'queued' &&
                          (task.status === 'paused' ? (
                            <button
                              type="button"
                              onClick={() => onResumeTask(task.id)}
                              className="inline-flex items-center gap-1 rounded bg-[#006A63] px-2 py-0.5 text-[11px] font-semibold text-white"
                            >
                              <Play className="h-3 w-3" />
                              Resume
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onPauseTask(task.id)}
                              className="inline-flex items-center gap-1 rounded border border-[#E1BFBB] px-2 py-0.5 text-[11px] font-semibold text-[#1C1B1C]"
                            >
                              <Pause className="h-3 w-3" />
                              Pause
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={() => onCancelTask(task.id)}
                          aria-label="Cancel book"
                          className="rounded p-0.5 text-[#760009] hover:bg-[#FEDAD6]/50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onRunInBackground}
              className="w-full rounded-[10px] border-[1.5px] border-[#8D706D] bg-[#FCF8F8] px-3 py-2 text-xs font-semibold text-[#1C1B1C] transition-colors hover:bg-[#F1EDED]"
            >
              Continue in Background (Browse Library)
            </button>
          </section>
        )}

        {/* Step 1 Panel: Upload */}
        {step === 1 && (
          <section className="flex flex-col gap-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center gap-3 rounded-[14px] border-[1.5px] border-dashed p-6 text-center transition-colors ${
                isDragging ? 'border-[#760009] bg-[#FEDAD6]/30' : 'border-[#8D706D] bg-white'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
              <CloudUpload className="h-9 w-9 text-[#760009]" />
              <h3 className="font-[family-name:var(--font-space-grotesk)] text-[18px] font-semibold text-[#1C1B1C]">
                Drop one or more PDFs
              </h3>
              <p className="text-[15px] text-[#59413E]">
                Processes up to 3 books at once locally in your browser; extras queue automatically.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 inline-flex items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-[#8D706D] bg-white px-5 py-2.5 text-sm font-semibold text-[#1C1B1C] transition-colors hover:bg-[#F7F3F3]"
              >
                {selectedFiles.length > 0 ? 'Add More PDFs' : 'Browse PDF Files'}
              </button>
            </div>

            {fileError && (
              <p className="rounded-[10px] bg-[#FEDAD6] px-4 py-2.5 text-xs font-semibold text-[#760009]">
                {fileError}
              </p>
            )}

            {/* OCR Languages */}
            <div className="flex flex-col gap-2">
              <h3 className="font-[family-name:var(--font-space-grotesk)] text-base font-semibold text-[#1C1B1C]">
                OCR Languages (for scanned pages)
              </h3>
              <div className="flex flex-wrap gap-2">
                {OCR_LANGUAGES.map((lang) => {
                  const active = ocrLanguages.includes(lang.code);
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => toggleLang(lang.code)}
                      className={`inline-flex items-center rounded-full border-[1.5px] px-4 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#760009] bg-[#760009] text-white'
                          : 'border-[#E1BFBB] bg-white text-[#1C1B1C] hover:border-[#8D706D]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Step 2 Panel: Reflow Rules */}
        {step === 2 && (
          <section className="flex flex-col gap-5">
            {/* Document Preset Chips */}
            <div className="flex flex-col gap-2">
              <h3 className="font-[family-name:var(--font-space-grotesk)] text-base font-semibold text-[#1C1B1C]">
                Document Preset
              </h3>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {DOC_PRESET_CHIPS.map((chip) => {
                  const active = docPreset === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDocPreset(chip.id)}
                      className={`shrink-0 inline-flex items-center rounded-full border-[1.5px] px-4 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#760009] bg-[#760009] text-white'
                          : 'border-[#E1BFBB] bg-white text-[#1C1B1C] hover:border-[#8D706D]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Typography Style Chips */}
            <div className="flex flex-col gap-2">
              <h3 className="font-[family-name:var(--font-space-grotesk)] text-base font-semibold text-[#1C1B1C]">
                Book Typography
              </h3>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {BUILT_IN_PRESETS.map((p) => {
                  const active = typographyPresetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTypographyPresetId(p.id)}
                      className={`shrink-0 inline-flex items-center rounded-full border-[1.5px] px-4 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#006A63] bg-[#006A63] text-white'
                          : 'border-[#E1BFBB] bg-white text-[#1C1B1C] hover:border-[#8D706D]'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cleanup & Reflow Toggles */}
            <div className="flex flex-col gap-3">
              <h3 className="font-[family-name:var(--font-space-grotesk)] text-base font-semibold text-[#1C1B1C]">
                Cleanup Rules
              </h3>

              {[
                {
                  key: 'stripHeaders' as const,
                  title: 'Strip headers & page numbers',
                  desc: 'Removes repeated running headers between pages.',
                },
                {
                  key: 'reflowColumns' as const,
                  title: 'Reflow multi-column text',
                  desc: 'Merges 2-column layouts into a single vertical stream.',
                },
                {
                  key: 'enableOcr' as const,
                  title: 'OCR scanned pages',
                  desc: 'Runs local WebAssembly OCR on image-only pages.',
                },
              ].map((item) => {
                const checked = cleanup[item.key];
                return (
                  <div
                    key={item.key}
                    onClick={() => setCleanup((c) => ({ ...c, [item.key]: !c[item.key] }))}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-[14px] border-[1.5px] border-[#E1BFBB] bg-white p-4"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-base font-semibold text-[#1C1B1C]">{item.title}</span>
                      <span className="text-[13px] text-[#59413E]">{item.desc}</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCleanup((c) => ({ ...c, [item.key]: !c[item.key] }));
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-[1.5px] transition-colors ${
                        checked
                          ? 'border-[#006A63] bg-[#006A63]'
                          : 'border-[#8D706D] bg-[#EBE7E7]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 translate-y-0.5 rounded-full transition-transform ${
                          checked
                            ? 'translate-x-5 bg-white'
                            : 'translate-x-0.5 bg-[#59413E]'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Step 3 Panel: Mobile Preview & Export */}
        {step === 3 && (
          <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-[14px] border-[1.5px] border-[#E1BFBB] bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#006A63]">Mobile PDF Preview</span>
                <span className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
                  {PAGE_SIZE_DIMENSIONS[exportPageSize].label}
                </span>
              </div>

              {convertedBook ? (
                <>
                  <h3 className="font-[family-name:var(--font-space-grotesk)] text-[20px] font-semibold text-[#1C1B1C]">
                    {convertedBook.toc[0]?.title || convertedBook.title}
                  </h3>
                  <p className="text-[15px] leading-relaxed text-[#1C1B1C]">
                    {convertedBook.blocks.find((b) => b.type === 'paragraph')?.text.slice(0, 220) ||
                      'Ready to export as a clean mobile-sized PDF.'}
                    ...
                  </p>
                </>
              ) : (
                <p className="text-[14px] text-[#59413E]">
                  Click &ldquo;Reflow &amp; Open Reader&rdquo; or &ldquo;Save PDF&rdquo; below to
                  process your PDFs locally first.
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2">
                <select
                  value={exportTheme}
                  onChange={(e) => setExportTheme(e.target.value as ThemeMode)}
                  className="rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-3 py-2 text-xs font-semibold text-[#1C1B1C]"
                >
                  <option value="light">Light Paper</option>
                  <option value="sepia">Sepia Book</option>
                  <option value="dark">Dark Mode</option>
                </select>
                <select
                  value={exportPageSize}
                  onChange={(e) => setExportPageSize(e.target.value as PageSizePreset)}
                  className="rounded-[10px] border-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-3 py-2 text-xs font-semibold text-[#1C1B1C]"
                >
                  {Object.entries(PAGE_SIZE_DIMENSIONS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Sticky Bottom Action Footer */}
      <footer className="sticky bottom-0 z-20 flex items-center gap-3 border-t-[1.5px] border-[#E1BFBB] bg-[#FCF8F8] px-4 py-3">
        <button
          type="button"
          disabled={isExporting || (selectedFiles.length === 0 && !convertedBook)}
          onClick={handleDownloadMobilePdf}
          className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-[#8D706D] bg-white px-4 py-3 text-sm font-semibold text-[#1C1B1C] transition-colors hover:bg-[#F7F3F3] disabled:opacity-50"
        >
          {isExporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          Save PDF
        </button>

        <button
          type="button"
          disabled={selectedFiles.length === 0 && !convertedBook}
          onClick={() => {
            if (convertedBook && selectedFiles.length === 0) {
              onOpenReader(convertedBook);
            } else {
              triggerConversion(true);
            }
          }}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#760009] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-50"
        >
          {selectedFiles.length > 1
            ? `Reflow ${selectedFiles.length} PDFs (Max 3 Parallel)`
            : 'Reflow & Open Reader'}
        </button>
      </footer>
    </div>
  );
}
