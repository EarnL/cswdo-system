import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

const ToastContext = createContext({
  pushToast: () => {},
  dismissToast: () => {},
});

const listeners = new Set();
let nextToastId = 1;

export function showToast(message, { tone = 'info', duration = 4500 } = {}) {
  const payload = { id: nextToastId++, message: String(message || ''), tone, duration };
  listeners.forEach((listener) => listener(payload));
  return payload.id;
}

export const toast = {
  info: (message, options) => showToast(message, { ...options, tone: 'info' }),
  success: (message, options) => showToast(message, { ...options, tone: 'success' }),
  warning: (message, options) => showToast(message, { ...options, tone: 'warning' }),
  error: (message, options) => showToast(message, { ...options, tone: 'error', duration: 6000 }),
};

const toneStyles = {
  info: 'border-sky-200 bg-white text-slate-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  error: 'border-rose-200 bg-rose-50 text-rose-900',
};

const toneAccent = {
  info: 'bg-brand-hover',
  success: 'bg-emerald-600',
  warning: 'bg-amber-500',
  error: 'bg-rose-600',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((payload) => {
    setToasts((prev) => [...prev.slice(-4), payload]);
    if (payload.duration > 0) {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== payload.id));
      }, payload.duration);
    }
  }, []);

  useEffect(() => {
    listeners.add(pushToast);
    return () => listeners.delete(pushToast);
  }, [pushToast]);

  const value = useMemo(() => ({ pushToast, dismissToast }), [pushToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== 'undefined' && toasts.length > 0
        ? createPortal(
            <div
              aria-live="polite"
              aria-atomic="false"
              className="pointer-events-none fixed bottom-4 right-4 z-[9998] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2.5"
            >
              {toasts.map((item) => (
                <div
                  key={item.id}
                  role={item.tone === 'error' ? 'alert' : 'status'}
                  className={`pointer-events-auto flex items-start gap-3 overflow-hidden rounded-xl border p-3.5 shadow-lg ${toneStyles[item.tone] || toneStyles.info}`}
                >
                  <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${toneAccent[item.tone] || toneAccent.info}`} aria-hidden="true" />
                  <p className="min-w-0 flex-1 text-sm font-medium leading-5">{item.message}</p>
                  <button
                    type="button"
                    onClick={() => dismissToast(item.id)}
                    aria-label="Dismiss notification"
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold opacity-70 hover:opacity-100"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>,
            document.body
          )
        : null}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
