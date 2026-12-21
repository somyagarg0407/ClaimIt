import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

function DeleteClaimDialog({
  open,
  onClose,
  onConfirm,
  schemeName,
  loading = false,
  error = "",
}) {
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Remove from My Claims?"
      description="This will remove the application tracker, document checklist progress, notes, and timeline for this scheme."
      itemLabel={schemeName}
      note="This only removes tracking from ClaimIt. It does not affect any application you may have submitted on an official government portal, nor does it remove the scheme from My Schemes."
      confirmLabel="Remove Tracker"
      loadingLabel="Removing..."
      loading={loading}
      error={error}
      variant="warning"
      icon={Trash2}
    />
  );
}

export { DeleteClaimDialog };
