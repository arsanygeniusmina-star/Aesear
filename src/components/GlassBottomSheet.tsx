import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

interface GlassBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  snapPoints?: number[];
  defaultSnap?: number;
}

export const GlassBottomSheet: React.FC<GlassBottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<number>(0);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleDragStart = (y: number) => {
    dragStartRef.current = y;
    isDraggingRef.current = true;
    sheetRef.current?.style.setProperty('transition', 'none');
  };

  const handleDragMove = (y: number) => {
    if (!isDraggingRef.current) return;
    const delta = y - dragStartRef.current;
    if (delta > 0) {
      sheetRef.current?.style.setProperty('transform', `translateY(${delta * 0.6}px)`);
    }
  };

  const handleDragEnd = (y: number) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    const delta = y - dragStartRef.current;
    sheetRef.current?.style.removeProperty('transition');
    sheetRef.current?.style.removeProperty('transform');
    if (delta > 100) {
      onClose();
    }
  };

  const onMouseDown = (e: React.MouseEvent) => handleDragStart(e.clientY);
  const onMouseMove = (e: React.MouseEvent) => handleDragMove(e.clientY);
  const onMouseUp = (e: React.MouseEvent) => handleDragEnd(e.clientY);
  const onTouchStart = (e: React.TouchEvent) => handleDragStart(e.touches[0].clientY);
  const onTouchMove = (e: React.TouchEvent) => handleDragMove(e.touches[0].clientY);
  const onTouchEnd = (e: React.TouchEvent) => handleDragEnd(e.changedTouches[0].clientY);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6"
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          {/* Scrim Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            aria-hidden="true"
          />

          {/* Glass Sheet Container */}
          <motion.div
            ref={sheetRef}
            initial={{ opacity: 0, y: 48, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 36, scale: 0.97 }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 38,
              mass: 1,
            }}
            className="glass-sheet relative z-10 flex max-h-[90dvh] w-full flex-col rounded-t-3xl md:max-w-lg md:rounded-3xl md:border md:border-white/15 depth-4"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {/* Mobile Drag Handle */}
            <div className="flex justify-center pt-3 pb-1 md:hidden" aria-hidden="true">
              <motion.div
                className="h-1.5 w-12 rounded-full bg-white/20"
                initial={{ scaleX: 0.8 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: 0.2, type: 'spring', stiffness: 500, damping: 30 }}
              />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="min-w-0">
                <h2 className="truncate font-display text-base font-semibold text-slate-100">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 truncate text-xs text-slate-400">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="pressable inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="glass-scroll flex-1 overflow-y-auto px-5 py-4 pb-safe">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1, duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              >
                {children}
              </motion.div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};