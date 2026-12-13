import { Trash2 } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";

function DeleteClaimDialog({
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
      title="Remove from My Claims?"
      description="This will remove the application tracker, document checklist progress, notes, and timeline for this scheme."
    >
      <div className="flex flex-col gap-4">
        {schemeName && (
          <div className="rounded-xl border border-gray-100 bg-gray-50/70 px-3.5 py-2.5 text-sm font-semibold text-ink dark:border-white/[0.06] dark:bg-white/[0.04] dark:text-white">
            {schemeName}
          </div>
        )}

        <p className="text-xs leading-relaxed text-gray-500 dark:text-[#8A8A8A]">
          This only removes tracking from ClaimIt. It does not affect any application you may have submitted on an official government portal, nor does it remove the scheme from My Schemes.
        </p>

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
            variant="outline"
            onClick={onConfirm}
            disabled={loading}
            className="border-gray-300 text-ink hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/[0.08]"
          >
            <Trash2 className="h-4 w-4" strokeWidth={2} />
            {loading ? "Removing..." : "Remove Tracker"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export { DeleteClaimDialog };
