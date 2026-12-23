import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

const ToastContext = createContext(null);

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, description, variant = "success", duration = 4000, action = null }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, title, description, variant, action },
      ]);

      if (duration > 0) {
        window.setTimeout(() => {
          dismiss(id);
        }, duration);
      }

      return id;
    },
    [dismiss]
  );

  const value = useMemo(
    () => ({
      showToast,
      dismiss,
      success: (title, description, opts) =>
        showToast({ title, description, variant: "success", ...opts }),
      error: (title, description, opts) =>
        showToast({ title, description, variant: "error", ...opts }),
      warning: (title, description, opts) =>
        showToast({ title, description, variant: "warning", duration: 6000, ...opts }),
      info: (title, description, opts) =>
        showToast({ title, description, variant: "info", ...opts }),
    }),
    [showToast, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 bottom-4 z-[90] flex w-full max-w-sm flex-col gap-2.5 sm:right-6 sm:bottom-6"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const Icon = TOAST_ICONS[toast.variant] || Info;
            return (
              <motion.div
                key={toast.id}
                layout
                initial={{ opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                role="status"
                className={cn(
                  "liquid-glass-surface pointer-events-auto flex items-start gap-3 rounded-2xl p-4",
                  toast.variant === "error"
                    ? "border-gray-300/80 dark:border-white/20"
                    : toast.variant === "warning"
                      ? "border-amber-200/80 dark:border-amber-700/40"
                      : "border-brand-200/70 dark:border-brand-500/25"
                )}
              >
                <div
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                    toast.variant === "error"
                      ? "bg-gray-100 text-ink dark:bg-white/[0.08] dark:text-white"
                      : toast.variant === "warning"
                        ? "bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400"
                        : "bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400"
                  )}
                >
                  <Icon className="h-4 w-4" strokeWidth={2} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink dark:text-white">
                    {toast.title}
                  </p>
                  {toast.description && (
                    <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                      {toast.description}
                    </p>
                  )}
                  {toast.action && toast.action.label && (
                    <button
                      type="button"
                      onClick={() => {
                        toast.action.onClick?.();
                        dismiss(toast.id);
                      }}
                      className="mt-2 inline-flex items-center rounded-full border border-brand-600/25 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800 transition-colors hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:border-brand-400/30 dark:bg-brand-600/15 dark:text-brand-300 dark:hover:bg-brand-600/25"
                    >
                      {toast.action.label}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used inside ToastProvider.");
  }
  return ctx;
}

function useOptionalToast() {
  return useContext(ToastContext);
}

// eslint-disable-next-line react-refresh/only-export-components
export { ToastProvider, useToast, useOptionalToast };
