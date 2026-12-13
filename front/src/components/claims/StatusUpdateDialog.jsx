import { useEffect, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  CLAIM_STATUSES,
  CONFIRMATION_REQUIRED_STATUSES,
  STATUS_META,
  normalizeClaimStatus,
} from "@/lib/claims";
import { cn } from "@/lib/utils";

const CONFIRMATION_PROMPTS = {
  "Application Submitted":
    "I confirm that I have submitted this application myself on the official government portal.",
  Approved:
    "I confirm that my application has been officially approved by the concerned department.",
  Rejected:
    "I confirm that I have received an official rejection for this application.",
};

function StatusUpdateDialog({
  open,
  onClose,
  onConfirm,
  claim,
  loading = false,
}) {
  const currentStatus = normalizeClaimStatus(claim?.status);
  const [selectedStatus, setSelectedStatus] = useState(currentStatus);
  const [confirmed, setConfirmed] = useState(false);
  const [applicationId, setApplicationId] = useState(claim?.applicationId || "");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (open && claim) {
      setSelectedStatus(normalizeClaimStatus(claim.status));
      setConfirmed(false);
      setApplicationId(claim.applicationId || "");
      setNote("");
    }
  }, [open, claim]);

  function handleSelectStatus(status) {
    setSelectedStatus(status);
    setConfirmed(false);
  }

  const requiresConfirmation =
    selectedStatus !== currentStatus &&
    CONFIRMATION_REQUIRED_STATUSES.has(selectedStatus);

  const isUnchanged = selectedStatus === currentStatus;
  const canSubmit = !loading && !isUnchanged && (!requiresConfirmation || confirmed);

  function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;

    const payload = { status: selectedStatus };
    if (selectedStatus === "Application Submitted" && applicationId.trim()) {
      payload.applicationId = applicationId.trim();
    }
    if (note.trim()) {
      payload.note = note.trim();
    }

    onConfirm(payload);
  }

  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      title="Update Application Status"
      description={
        claim?.scheme?.name
          ? `Select the current stage for ${claim.scheme.name}.`
          : "Choose your current application status."
      }
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid max-h-[280px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {CLAIM_STATUSES.map((status) => {
            const meta = STATUS_META[status];
            const Icon = meta.icon;
            const isSelected = selectedStatus === status;
            const isCurrent = currentStatus === status;

            return (
              <button
                key={status}
                type="button"
                onClick={() => handleSelectStatus(status)}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all duration-150",
                  isSelected
                    ? "border-brand-600 bg-brand-25/80 dark:border-brand-500 dark:bg-brand-600/15"
                    : "border-gray-100 bg-white hover:border-brand-200 dark:border-white/[0.06] dark:bg-[#0A0A0A] dark:hover:border-brand-500/30"
                )}
              >
                <div
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                    isSelected
                      ? "bg-brand-800 text-white"
                      : "bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-[#B5B5B5]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-ink dark:text-white">
                      {status}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] font-medium text-brand-700 dark:text-brand-400">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-gray-500 dark:text-[#8A8A8A]">
                    {meta.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {requiresConfirmation && (
          <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-25/70 p-3.5 dark:border-brand-600/30 dark:bg-brand-600/10">
            <div className="flex items-start gap-2 text-xs font-medium text-brand-800 dark:text-brand-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
              <span>Explicit confirmation required</span>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-ink dark:text-white">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-800 focus:ring-brand-600"
              />
              <span>{CONFIRMATION_PROMPTS[selectedStatus]}</span>
            </label>

            {selectedStatus === "Application Submitted" && (
              <Input
                label="Application Reference ID (optional)"
                name="applicationId"
                value={applicationId}
                onChange={(e) => setApplicationId(e.target.value)}
                placeholder="Enter official acknowledgement number if available"
                maxLength={100}
              />
            )}
          </div>
        )}

        <Input
          label="Update Note (optional)"
          name="statusNote"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={
            selectedStatus === "On Hold"
              ? "e.g., Waiting for income certificate renewal"
              : "e.g., Add brief context for your timeline"
          }
          maxLength={500}
        />

        <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            <Check className="h-4 w-4" strokeWidth={2} />
            {loading ? "Updating..." : "Save Status"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export { StatusUpdateDialog };
