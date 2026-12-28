'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ActiveConversionTask,
  BookDocument,
  CleanupOptions,
  ConversionJob,
  DocumentCategory,
  OcrLanguage,
} from '@/types/book';
import {
  deleteBook,
  deleteConversionJob,
  listBooks,
  listConversionJobs,
  updateBookPreset,
  updateBookReadingProgress,
} from '@/lib/db';
import { ConversionController } from '@/lib/pipeline/conversion-engine';
import { LibraryView } from '@/components/LibraryView';
import { TransformFlow } from '@/components/TransformFlow';
import { ReaderPreview } from '@/components/ReaderPreview';
import { BackgroundJobBanner } from '@/components/BackgroundJobBanner';

type ActiveScreen = 'library' | 'transform' | 'reader';

const MAX_CONCURRENT_CONVERSIONS = 3;

export default function BookifyApp() {
  const [screen, setScreen] = useState<ActiveScreen>('library');
  const [books, setBooks] = useState<BookDocument[]>([]);
  const [activeBook, setActiveBook] = useState<BookDocument | null>(null);
  const [convertedBook, setConvertedBook] = useState<BookDocument | null>(null);

  const [tasks, setTasks] = useState<ActiveConversionTask[]>([]);
  const [interruptedJobs, setInterruptedJobs] = useState<ConversionJob[]>([]);
  const [readyToastBook, setReadyToastBook] = useState<BookDocument | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const tasksRef = useRef<ActiveConversionTask[]>([]);
  const controllersRef = useRef<Map<string, ConversionController>>(new Map());
  const openReaderMapRef = useRef<Map<string, boolean>>(new Map());

  const syncTasks = () => {
    setTasks([...tasksRef.current]);
  };

  const refreshLibrary = async () => {
    try {
      const [savedBooks, savedJobs] = await Promise.all([listBooks(), listConversionJobs()]);
      setBooks(savedBooks);
      // Filter out jobs that are currently running in this session
      const activeIds = new Set(tasksRef.current.map((t) => t.resumeJob?.id).filter(Boolean));
      setInterruptedJobs(savedJobs.filter((j) => !activeIds.has(j.id)));
    } catch (err) {
      console.warn('Could not load IndexedDB library:', err);
    }
  };

  useEffect(() => {
    refreshLibrary();
  }, []);

  const pumpQueue = () => {
    while (controllersRef.current.size < MAX_CONCURRENT_CONVERSIONS) {
      const nextTask = tasksRef.current.find((t) => t.status === 'queued');
      if (!nextTask) break;

      nextTask.status = 'running';
      const controller = new ConversionController();
      controllersRef.current.set(nextTask.id, controller);
      syncTasks();

      controller
        .convertPdf({
          file: nextTask.file,
          resumeJob: nextTask.resumeJob,
          ocrLanguages: nextTask.ocrLanguages,
          presetId: nextTask.presetId,
          category: nextTask.category,
          cleanupOptions: nextTask.cleanupOptions,
          onProgress: (p) => {
            const target = tasksRef.current.find((t) => t.id === nextTask.id);
            if (!target) return;
            target.progress = p;
            if (p.stage === 'paused') target.status = 'paused';
            else if (target.status === 'paused' && p.stage !== 'cancelled') target.status = 'running';
            syncTasks();
          },
        })
        .then(async (book) => {
          const shouldOpenReader = openReaderMapRef.current.get(nextTask.id) ?? false;
          openReaderMapRef.current.delete(nextTask.id);
          controllersRef.current.delete(nextTask.id);
          tasksRef.current = tasksRef.current.filter((t) => t.id !== nextTask.id);
          syncTasks();

          if (book) {
            setConvertedBook(book);
            await refreshLibrary();
            if (shouldOpenReader) {
              setActiveBook(book);
              setScreen('reader');
            } else {
              setReadyToastBook(book);
            }
          } else {
            await refreshLibrary();
          }

          pumpQueue();
        })
        .catch(async (err) => {
          openReaderMapRef.current.delete(nextTask.id);
          controllersRef.current.delete(nextTask.id);
          tasksRef.current = tasksRef.current.filter((t) => t.id !== nextTask.id);
          syncTasks();

          const message = err instanceof Error ? err.message : 'PDF conversion failed.';
          setErrorMessage(message);
          await refreshLibrary();
          pumpQueue();
        });
    }
  };

  const handleEnqueueFiles = (params: {
    files: File[];
    ocrLanguages: OcrLanguage[];
    presetId: string;
    category?: DocumentCategory;
    cleanupOptions: CleanupOptions;
    openReaderAfter: boolean;
  }) => {
    setErrorMessage(null);
    setReadyToastBook(null);

    for (const file of params.files) {
      const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const newTask: ActiveConversionTask = {
        id,
        fileName: file.name,
        fileSizeBytes: file.size,
        status: 'queued',
        file,
        ocrLanguages: params.ocrLanguages,
        presetId: params.presetId,
        category: params.category,
        cleanupOptions: params.cleanupOptions,
        progress: {
          stage: 'inspecting',
          currentPage: 0,
          totalPages: 0,
          nativePages: 0,
          ocrPages: 0,
          ocrSubProgress: 0,
          elapsedMs: 0,
          estimatedRemainingMs: null,
          statusText: 'Queued...',
        },
      };
      tasksRef.current.push(newTask);
      openReaderMapRef.current.set(id, params.openReaderAfter && params.files.length === 1);
    }

    syncTasks();
    pumpQueue();
  };

  const handleResumeInterrupted = (job: ConversionJob) => {
    setErrorMessage(null);
    setReadyToastBook(null);
    const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newTask: ActiveConversionTask = {
      id,
      fileName: job.fileName,
      fileSizeBytes: job.fileSizeBytes,
      status: 'queued',
      resumeJob: job,
      ocrLanguages: job.ocrLanguages,
      presetId: job.presetId,
      category: job.category,
      cleanupOptions: job.cleanupOptions,
      progress: {
        stage: 'inspecting',
        currentPage: job.completedPages,
        totalPages: job.totalPages,
        nativePages: 0,
        ocrPages: 0,
        ocrSubProgress: 0,
        elapsedMs: 0,
        estimatedRemainingMs: null,
        statusText: `Resuming from page ${job.completedPages + 1}...`,
      },
    };
    tasksRef.current.push(newTask);
    openReaderMapRef.current.set(id, false);
    setInterruptedJobs((prev) => prev.filter((j) => j.id !== job.id));
    syncTasks();
    pumpQueue();
  };

  const handleDiscardInterrupted = async (jobId: string) => {
    await deleteConversionJob(jobId);
    setInterruptedJobs((prev) => prev.filter((j) => j.id !== jobId));
  };

  const handlePauseTask = (taskId: string) => {
    controllersRef.current.get(taskId)?.pause();
  };

  const handleResumeTask = (taskId: string) => {
    controllersRef.current.get(taskId)?.resume();
  };

  const handleCancelTask = (taskId: string) => {
    openReaderMapRef.current.delete(taskId);
    const controller = controllersRef.current.get(taskId);
    if (controller) {
      controller.cancel();
    } else {
      // Queued task not yet started
      tasksRef.current = tasksRef.current.filter((t) => t.id !== taskId);
      syncTasks();
    }
  };

  const handleRunInBackground = () => {
    for (const id of openReaderMapRef.current.keys()) {
      openReaderMapRef.current.set(id, false);
    }
    setScreen('library');
  };

  const handleUpdateBookPreset = async (presetId: string) => {
    if (!activeBook) return;
    const updated = await updateBookPreset(activeBook.id, presetId);
    if (updated) {
      setActiveBook(updated);
      await refreshLibrary();
    }
  };

  const handleUpdateReadingProgress = async (
    currentReaderPage: number,
    readingProgress: number
  ) => {
    if (!activeBook) return;
    const updated = await updateBookReadingProgress(
      activeBook.id,
      currentReaderPage,
      readingProgress
    );
    if (updated) {
      setActiveBook(updated);
      await refreshLibrary();
    }
  };

  const handleDeleteBook = async (id: string) => {
    await deleteBook(id);
    if (activeBook?.id === id) {
      setActiveBook(null);
    }
    await refreshLibrary();
  };

  return (
    <div className="min-h-screen bg-[#FCF8F8]">
      {errorMessage && (
        <div className="mx-auto max-w-[440px] px-4 pt-3">
          <div className="rounded-[10px] border border-[#E1BFBB] bg-[#FEDAD6] px-4 py-2.5 text-xs font-semibold text-[#760009]">
            {errorMessage}
          </div>
        </div>
      )}

      {readyToastBook && screen !== 'transform' && (
        <div className="mx-auto max-w-[440px] px-4 pt-3">
          <div className="flex items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-[#006A63] bg-[#99EFE5]/40 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#006F67]">
                Background Conversion Complete
              </p>
              <p className="truncate text-sm font-semibold text-[#1C1B1C]">
                {readyToastBook.title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveBook(readyToastBook);
                setReadyToastBook(null);
                setScreen('reader');
              }}
              className="shrink-0 rounded-[10px] bg-[#006A63] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Read Now
            </button>
          </div>
        </div>
      )}

      {screen !== 'transform' && (
        <BackgroundJobBanner
          tasks={tasks}
          onPauseTask={handlePauseTask}
          onResumeTask={handleResumeTask}
          onCancelTask={handleCancelTask}
          onExpand={() => {
            for (const id of openReaderMapRef.current.keys()) {
              openReaderMapRef.current.set(id, false);
            }
            setScreen('transform');
          }}
          interruptedJobs={interruptedJobs}
          onResumeInterrupted={handleResumeInterrupted}
          onDiscardInterrupted={handleDiscardInterrupted}
        />
      )}

      {screen === 'library' && (
        <LibraryView
          books={books}
          onOpenBook={(book) => {
            setActiveBook(book);
            setScreen('reader');
          }}
          onDeleteBook={handleDeleteBook}
          onImportPdf={() => {
            setConvertedBook(null);
            setErrorMessage(null);
            setScreen('transform');
          }}
        />
      )}

      {screen === 'transform' && (
        <TransformFlow
          onBack={handleRunInBackground}
          onEnqueueFiles={handleEnqueueFiles}
          tasks={tasks}
          onPauseTask={handlePauseTask}
          onResumeTask={handleResumeTask}
          onCancelTask={handleCancelTask}
          onRunInBackground={handleRunInBackground}
          convertedBook={convertedBook}
          onOpenReader={(book) => {
            setActiveBook(book);
            setScreen('reader');
          }}
        />
      )}

      {screen === 'reader' && activeBook && (
        <ReaderPreview
          book={activeBook}
          onBack={() => setScreen('library')}
          onUpdatePreset={handleUpdateBookPreset}
          onUpdateReadingProgress={handleUpdateReadingProgress}
        />
      )}
    </div>
  );
}
