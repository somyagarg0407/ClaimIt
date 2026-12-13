import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = "max-w-md",
}) {
  useEffect(() => {
    if (!open) return undefined;

    function handleKeyDown(e) {
      if (e.key === "Escape") onClose?.();
    }
    document.addEventListener("keydown", handleKeyDown);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6">
          <motion.div
            key="dialog-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 bg-ink/40 backdrop-blur-sm dark:bg-black/70"
          />

          <motion.div
            key="dialog-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? "claimit-dialog-title" : undefined}
            aria-describedby={description ? "claimit-dialog-description" : undefined}
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              "relative z-10 w-full rounded-2xl border border-gray-100 bg-white p-6 shadow-lift dark:border-white/[0.08] dark:bg-[#111111] dark:shadow-lift-dark",
              maxWidthClass
            )}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                {title && (
                  <h2
                    id="claimit-dialog-title"
                    className="font-display text-lg font-semibold text-ink dark:text-white"
                  >
                    {title}
                  </h2>
                )}
                {description && (
                  <p
                    id="claimit-dialog-description"
                    className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]"
                  >
                    {description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            {children && <div className="mt-5">{children}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export { Dialog };
