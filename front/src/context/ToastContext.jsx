import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

const ToastContext = createContext(null);

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, description, variant = "success", duration = 4000 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);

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
      success: (title, description) =>
        showToast({ title, description, variant: "success" }),
      error: (title, description) =>
        showToast({ title, description, variant: "error" }),
      info: (title, description) =>
        showToast({ title, description, variant: "info" }),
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
                  "pointer-events-auto flex items-start gap-3 rounded-2xl border bg-white p-4 shadow-lift dark:bg-[#111111] dark:shadow-lift-dark",
                  toast.variant === "error"
                    ? "border-gray-300 dark:border-white/20"
                    : "border-brand-100 dark:border-brand-600/30"
                )}
              >
                <div
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                    toast.variant === "error"
                      ? "bg-gray-100 text-ink dark:bg-white/[0.08] dark:text-white"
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

// eslint-disable-next-line react-refresh/only-export-components
export { ToastProvider, useToast };
