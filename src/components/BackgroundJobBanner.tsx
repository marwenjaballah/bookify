'use client';

import { Loader2, Pause, Play, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { ActiveConversionTask, ConversionJob } from '@/types/book';

interface BackgroundJobBannerProps {
  tasks: ActiveConversionTask[];
  onPauseTask: (taskId: string) => void;
  onResumeTask: (taskId: string) => void;
  onCancelTask: (taskId: string) => void;
  onExpand: () => void;
  interruptedJobs: ConversionJob[];
  onResumeInterrupted: (job: ConversionJob) => void;
  onDiscardInterrupted: (jobId: string) => void;
}

export function BackgroundJobBanner({
  tasks,
  onPauseTask,
  onResumeTask,
  onCancelTask,
  onExpand,
  interruptedJobs,
  onResumeInterrupted,
  onDiscardInterrupted,
}: BackgroundJobBannerProps) {
  if (tasks.length > 0) {
    const runningCount = tasks.filter((t) => t.status === 'running' || t.status === 'paused').length;
    const queuedCount = tasks.filter((t) => t.status === 'queued').length;

    return (
      <div className="mx-auto w-full max-w-[440px] px-4 pt-3">
        <div className="flex flex-col gap-3 rounded-[14px] border-[1.5px] border-[#8D706D] bg-white p-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#99EFE5] px-2.5 py-0.5 text-[11px] font-semibold text-[#006F67]">
              <Loader2 className="h-3 w-3 animate-spin" />
              In Background · {runningCount} active{queuedCount > 0 ? `, ${queuedCount} queued` : ''}
            </span>
            <button
              type="button"
              onClick={onExpand}
              className="text-[11px] font-semibold text-[#760009] hover:underline"
            >
              Details
            </button>
          </div>

          <div className="flex flex-col gap-2.5 divide-y divide-[#EBE7E7]">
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
                <div key={task.id} className={idx > 0 ? 'pt-2.5' : ''}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-[family-name:var(--font-space-grotesk)] text-xs font-semibold text-[#1C1B1C]">
                      {task.fileName.replace(/\.pdf$/i, '')}
                    </span>
                    <span className="shrink-0 font-[family-name:var(--font-space-mono)] text-[11px] text-[#006A63] tabular-nums">
                      {task.status === 'queued'
                        ? 'Queued'
                        : `${progress.currentPage}/${progress.totalPages || '?'} · ${pct}%`}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EBE7E7]">
                      <div
                        className="h-full rounded-full bg-[#006A63] transition-all duration-300"
                        style={{ width: `${task.status === 'queued' ? 0 : pct}%` }}
                      />
                    </div>

                    {task.status !== 'queued' &&
                      (task.status === 'paused' ? (
                        <button
                          type="button"
                          onClick={() => onResumeTask(task.id)}
                          aria-label="Resume task"
                          className="rounded p-1 text-[#006A63] hover:bg-[#F7F3F3]"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onPauseTask(task.id)}
                          aria-label="Pause task"
                          className="rounded p-1 text-[#59413E] hover:bg-[#F7F3F3]"
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </button>
                      ))}

                    <button
                      type="button"
                      onClick={() => onCancelTask(task.id)}
                      aria-label="Cancel task"
                      className="rounded p-1 text-[#760009] hover:bg-[#FEDAD6]/50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (interruptedJobs.length > 0) {
    const job = interruptedJobs[0];
    const pct =
      job.totalPages > 0 ? Math.round((job.completedPages / job.totalPages) * 100) : 0;

    return (
      <div className="mx-auto w-full max-w-[440px] px-4 pt-3">
        <div className="flex items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-[#8D706D] bg-[#F7F3F3] p-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#760009]">
              Unfinished Background Job{interruptedJobs.length > 1 ? ` (${interruptedJobs.length})` : ''}
            </p>
            <p className="truncate font-[family-name:var(--font-space-grotesk)] text-sm font-semibold text-[#1C1B1C]">
              {job.fileName.replace(/\.pdf$/i, '')}
            </p>
            <p className="font-[family-name:var(--font-space-mono)] text-xs text-[#59413E] tabular-nums">
              {job.completedPages}/{job.totalPages} pp ({pct}%) saved
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onResumeInterrupted(job)}
              className="inline-flex items-center gap-1 rounded-[10px] bg-[#006A63] px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Resume
            </button>
            <button
              type="button"
              onClick={() => onDiscardInterrupted(job.id)}
              aria-label="Discard unfinished job"
              className="rounded-[10px] border border-[#E1BFBB] bg-white p-2 text-[#760009] hover:bg-[#FEDAD6]/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
