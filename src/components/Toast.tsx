import React, { useEffect } from 'react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onClose }) => {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      onClose();
    }, 3500);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast) return null;

  const styles = {
    success:
      'bg-slate-900/95 dark:bg-slate-800/95 text-white border-emerald-500/40',
    error:
      'bg-rose-600/95 text-white border-rose-400/40',
    info:
      'bg-slate-900/95 dark:bg-slate-800/95 text-white border-indigo-500/40',
  };

  const icons = {
    success: <i className="fi fi-sr-check-circle text-base text-emerald-400 shrink-0" />,
    error: <i className="fi fi-sr-exclamation text-base text-white shrink-0" />,
    info: <i className="fi fi-sr-info text-base text-indigo-400 shrink-0" />,
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="toast fixed top-4 left-4 right-4 sm:left-auto sm:top-5 sm:right-5 z-[90] no-print animate-fadeIn pointer-events-none flex justify-end"
    >
      <div
        className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-xl text-xs sm:text-sm font-semibold max-w-sm w-full sm:w-auto ${styles[toast.type]}`}
      >
        {icons[toast.type]}
        <span className="flex-1 leading-snug">{toast.message}</span>
        <button
          onClick={onClose}
          aria-label="Dismiss notification"
          className="opacity-70 hover:opacity-100 p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <i className="fi fi-sr-cross text-[10px]" />
        </button>
      </div>
    </div>
  );
};
