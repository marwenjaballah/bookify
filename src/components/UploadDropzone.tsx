'use client';

import { useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  FileText,
  Languages,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { OcrLanguage, TypographyPreset } from '@/types/book';
import { BUILT_IN_PRESETS, OCR_LANGUAGES } from '@/lib/presets';

interface UploadDropzoneProps {
  selectedPresetId: string;
  onSelectPreset: (id: string) => void;
  selectedLanguages: OcrLanguage[];
  onToggleLanguage: (lang: OcrLanguage) => void;
  onStartConversion: (file: File) => void;
  presets?: TypographyPreset[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadDropzone({
  selectedPresetId,
  onSelectPreset,
  selectedLanguages,
  onToggleLanguage,
  onStartConversion,
  presets = BUILT_IN_PRESETS,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const handleFile = (file: File | undefined | null) => {
    setFileError(null);
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFileError('Please select a valid PDF file (.pdf).');
      return;
    }
    setSelectedFile(file);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Hero Banner */}
      <div className="space-y-2 text-center sm:text-left">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" />
          100% Client-Side • Zero Uploads • Works Offline
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Turn any PDF into a mobile-first book
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Scanned, multi-column, or digital PDFs are inspected page-by-page, OCR&apos;d locally via
          WebAssembly, and reflowed for comfortable phone reading.
        </p>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
        className={`group relative cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition sm:p-10 ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
            : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/80 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-500'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        {!selectedFile ? (
          <div className="flex flex-col items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 transition group-hover:scale-105 dark:bg-indigo-950 dark:text-indigo-400">
              <Upload className="h-7 w-7" />
            </div>
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                Drop your PDF here, or tap to browse
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Supports digital PDFs, scanned books, and mixed documents
              </p>
            </div>
          </div>
        ) : (
          <div
            className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-4 text-left dark:bg-slate-800/80"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatBytes(selectedFile.size)} • Ready for local inspection
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFile(null)}
              aria-label="Remove selected file"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {fileError && (
        <p className="rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {fileError}
        </p>
      )}

      {/* OCR Language Selector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Languages className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            OCR Languages (for scanned pages)
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {OCR_LANGUAGES.map((lang) => {
            const active = selectedLanguages.includes(lang.code);
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => onToggleLanguage(lang.code)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {active && <Check className="h-3.5 w-3.5" />}
                <span>{lang.label}</span>
                <span className="opacity-60">({lang.nativeName})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Typography Preset Picker */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Mobile Book Typography Preset
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {presets.map((preset) => {
            const active = preset.id === selectedPresetId;
            const swatchBg =
              preset.theme === 'sepia'
                ? 'bg-[#FBF5E9] text-[#3E2F1C] border-[#E5D7BF]'
                : preset.theme === 'dark'
                  ? 'bg-slate-900 text-slate-100 border-slate-700'
                  : 'bg-white text-slate-900 border-slate-200';
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-indigo-600 ring-2 ring-indigo-600/20 dark:border-indigo-400'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {preset.name}
                    </span>
                    {active && (
                      <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {preset.description}
                  </p>
                </div>
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${swatchBg} ${
                    preset.fontFamily === 'serif' ? 'font-serif' : 'font-sans'
                  }`}
                >
                  Aa
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Action */}
      <button
        type="button"
        disabled={!selectedFile}
        onClick={() => selectedFile && onStartConversion(selectedFile)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-4 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
      >
        <Sparkles className="h-4 w-4" />
        {selectedFile ? 'Convert PDF to Mobile Book' : 'Select a PDF to Continue'}
      </button>
    </div>
  );
}
