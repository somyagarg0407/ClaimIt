import { ClipboardList, Info } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";

function StartTrackingDialog({
  open,
  onClose,
  onConfirm,
  schemeName,
  loading = false,
}) {
  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      title="Start tracking this application?"
      description="Add this scheme to My Claims to manage your application progress, documents and important updates."
    >
      <div className="flex flex-col gap-4">
        {schemeName && (
          <div className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50/70 px-3.5 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.04]">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
              <ClipboardList className="h-4 w-4" strokeWidth={2} />
            </div>
            <span className="text-sm font-semibold text-ink dark:text-white line-clamp-2">
              {schemeName}
            </span>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl bg-brand-25/80 p-3.5 text-xs leading-relaxed text-brand-800 dark:bg-brand-600/10 dark:text-brand-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" strokeWidth={2} />
          <span>
            Tracking starts at <strong>Planning to Apply</strong>. ClaimIt helps you organize documents and progress — applications are always submitted by you on the official government portal.
          </span>
        </div>

        <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "Starting..." : "Start Tracking"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export { StartTrackingDialog };
