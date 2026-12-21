import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  itemLabel,
  note,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  loading = false,
  loadingLabel = "Processing...",
  error = "",
  variant = "destructive",
  requireTypedText = "",
  confirmDisabled = false,
  icon: Icon = Trash2,
  children,
}) {
  const [typedValue, setTypedValue] = useState("");

  useEffect(() => {
    if (!open) {
      setTypedValue("");
    }
  }, [open]);

  const typedMismatch =
    Boolean(requireTypedText) &&
    typedValue.trim().toUpperCase() !== String(requireTypedText).toUpperCase();

  const isDisabled = loading || confirmDisabled || typedMismatch;
  const isDestructive = variant === "destructive";

  function handleSubmit(e) {
    e.preventDefault();
    if (!isDisabled) {
      onConfirm?.();
    }
  }

  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      title={title}
      description={description}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {itemLabel && (
          <div className="flex items-start gap-2.5 rounded-xl border border-gray-200/80 bg-gray-50/80 px-3.5 py-2.5 text-sm font-semibold text-ink dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white">
            <AlertTriangle
              className={cn(
                "mt-0.5 h-4 w-4 shrink-0",
                isDestructive
                  ? "text-red-600 dark:text-red-400"
                  : "text-brand-700 dark:text-brand-400"
              )}
              strokeWidth={2}
            />
            <span className="min-w-0 break-words">{itemLabel}</span>
          </div>
        )}

        {children}

        {requireTypedText && (
          <Input
            label={`Type ${requireTypedText} to confirm`}
            name="confirmDeleteText"
            autoComplete="off"
            placeholder={requireTypedText}
            value={typedValue}
            onChange={(e) => setTypedValue(e.target.value)}
            disabled={loading}
          />
        )}

        {note && (
          <p className="text-xs leading-relaxed text-gray-500 dark:text-[#8A8A8A]">
            {note}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
          >
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={isDestructive ? "primary" : "outline"}
            disabled={isDisabled}
            className={cn(
              isDestructive
                ? "bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600 dark:bg-red-600 dark:text-white dark:hover:bg-red-500"
                : "border-gray-300 text-ink hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/[0.08]"
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={2} />
            {loading ? loadingLabel : confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export { ConfirmDialog };
