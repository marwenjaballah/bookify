'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, WifiOff } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PwaRegistrar() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    setIsOffline(!navigator.onLine);

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if ('serviceWorker' in navigator) {
      let hadController = Boolean(navigator.serviceWorker.controller);

      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          reg.update().catch(() => {});
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && hadController) {
                setUpdateAvailable(true);
              }
            });
          });
        })
        .catch((err) => {
          console.warn('Service worker registration failed:', err);
        });

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) {
          setUpdateAvailable(true);
        }
        hadController = true;
      });
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  return (
    <div className="flex items-center gap-2">
      {updateAvailable && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#006A63] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Update Ready
        </button>
      )}
      {installPrompt && (
        <button
          type="button"
          onClick={handleInstall}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#760009] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#991B1B]"
        >
          <Download className="h-3.5 w-3.5" />
          Install
        </button>
      )}
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#99EFE5] px-3 py-1.5 text-xs font-semibold text-[#006F67]">
        {isOffline ? (
          <WifiOff className="h-3.5 w-3.5" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5" />
        )}
        Offline Ready
      </span>
    </div>
  );
}
