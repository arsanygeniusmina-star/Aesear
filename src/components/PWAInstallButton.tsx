import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  prompt(): Promise<void>;
}

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    setIsIOS(/iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream);

    const handler = (e: Event) => {
      const promptEvent = e as BeforeInstallPromptEvent;
      promptEvent.preventDefault();
      setDeferredPrompt(promptEvent);
      if (!isIOS) setShowPrompt(true);
    };

    window.addEventListener('beforeinstallprompt', handler);

    // iOS - show after a delay if not in standalone
    if (isIOS && !window.matchMedia('(display-mode: standalone)').matches) {
      const timer = setTimeout(() => setShowPrompt(true), 3000);
      return () => clearTimeout(timer);
    }

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, [isIOS]);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setShowPrompt(false);
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
  };

  if (!showPrompt) return null;

  if (isIOS) {
    return (
      <motion.div
        className="fixed bottom-20 left-4 right-4 md:bottom-24 md:left-auto md:right-4 md:w-80 z-50"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      >
        <div className="glass-sheet rounded-2xl p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="font-display text-sm font-semibold text-slate-100">
                Install ARSEAR
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Tap the Share button, then "Add to Home Screen" for full-screen voice companion access.
              </p>
            </div>
            <motion.button
              onClick={handleDismiss}
              className="pressable inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
            >
              <X className="h-5 w-5" />
            </motion.button>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <span className="text-xs text-slate-400">Share → Add to Home Screen</span>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.button
      type="button"
      onClick={handleInstall}
      className="pressable glass-surface inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 400, damping: 35 }}
    >
      <Download className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
      <span>Install App</span>
    </motion.button>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (online) return null;

  return (
    <motion.div
      className="fixed bottom-4 left-4 right-4 md:bottom-8 md:left-auto md:right-8 md:w-72 z-50"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ type: 'spring', stiffness: 400, damping: 35 }}
    >
      <div className="glass-panel rounded-2xl border-rose-400/30 bg-rose-500/15 px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-rose-100">
          <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse" />
          <span>Offline — changes sync when reconnected</span>
        </div>
      </div>
    </motion.div>
  );
};