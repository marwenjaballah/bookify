'use client';

import { CheckCircle2, Clock, Loader2, Pause, Play, XCircle } from 'lucide-react';
import { ConversionProgress, ConversionStage } from '@/types/book';

interface ConversionViewProps {
  fileName: string;
  progress: ConversionProgress;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

const STAGES: { key: ConversionStage; label: string }[] = [
  { key: 'inspecting', label: 'Inspecting' },
  { key: 'ocr', label: 'OCR' },
  { key: 'structuring', label: 'Structuring' },
  { key: 'building', label: 'Building Book' },
];

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function ConversionView({
  fileName,
  progress,
  onPause,
  onResume,
  onCancel,
}: ConversionViewProps) {
  const pct =
    progress.totalPages > 0
      ? Math.min(
          100,
          Math.round(
            ((progress.currentPage + (progress.stage === 'ocr' ? progress.ocrSubProgress : 0)) /
              progress.totalPages) *
              100
          )
        )
      : 0;

  const activeStageIdx = STAGES.findIndex((s) => s.key === progress.stage);
  const isPaused = progress.stage === 'paused';

  return (
    <div className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Local Browser Processing
          </p>
          <h2 className="mt-1 truncate text-lg font-bold text-slate-900 dark:text-white">
            {fileName}
          </h2>
        </div>
        <span className="shrink-0 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
          {pct}%
        </span>
      </div>

      {/* Stage Stepper */}
      <div className="grid grid-cols-4 gap-2">
        {STAGES.map((stage, idx) => {
          const isCompleted =
            progress.stage === 'done' || (activeStageIdx > idx && activeStageIdx !== -1);
          const isCurrent = stage.key === progress.stage;
          return (
            <div
              key={stage.key}
              className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition ${
                isCurrent
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                  : isCompleted
                    ? 'border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40'
              }`}
            >
              {isCompleted ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : isCurrent ? (
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
              ) : (
                <span className="h-4 w-4 rounded-full border-2 border-slate-300 dark:border-slate-600" />
              )}
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                {stage.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span>{progress.statusText}</span>
          <span>
            Page {progress.currentPage} / {progress.totalPages || '?'}
          </span>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Native Pages</p>
          <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
            {progress.nativePages}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">OCR Pages</p>
          <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
            {progress.ocrPages}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <Clock className="h-3 w-3" /> Elapsed
          </p>
          <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
            {formatDuration(progress.elapsedMs)}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Est. Remaining</p>
          <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
            {progress.estimatedRemainingMs !== null
              ? formatDuration(progress.estimatedRemainingMs)
              : '—'}
          </p>
        </div>
      </div>

      {/* Live Snippet */}
      {progress.previewSnippet && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Latest Extracted Text
          </p>
          <p className="line-clamp-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            {progress.previewSnippet}
          </p>
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-3">
        {isPaused ? (
          <button
            type="button"
            onClick={onResume}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            <Play className="h-4 w-4" />
            Resume
          </button>
        ) : (
          <button
            type="button"
            onClick={onPause}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Pause className="h-4 w-4" />
            Pause
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <XCircle className="h-4 w-4" />
          Cancel
        </button>
      </div>
    </div>
  );
}
