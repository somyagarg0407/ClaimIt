import { Check, PauseCircle, XCircle } from "lucide-react";
import { STATUS_META, TRACKER_STAGES, normalizeClaimStatus } from "@/lib/claims";
import { cn } from "@/lib/utils";

function ApplicationProgressTracker({ status }) {
  const normalizedStatus = normalizeClaimStatus(status);
  const meta = STATUS_META[normalizedStatus] || STATUS_META["Planning to Apply"];
  const isApproved = normalizedStatus === "Approved";
  const isRejected = normalizedStatus === "Rejected";
  const isOnHold = normalizedStatus === "On Hold";

  return (
    <div className="flex flex-col gap-5">
      {isRejected && (
        <div className="flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 dark:border-white/[0.1] dark:bg-white/[0.04]">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-gray-700 dark:text-gray-300" strokeWidth={2} />
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-ink dark:text-white">
              Application Marked Rejected
            </span>
            <span className="text-xs text-gray-500 dark:text-[#B5B5B5]">
              You confirmed this application was rejected. Review official rejection details or appeal options before taking next steps.
            </span>
          </div>
        </div>
      )}

      {isOnHold && (
        <div className="flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 dark:border-white/[0.1] dark:bg-white/[0.04]">
          <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-gray-700 dark:text-gray-300" strokeWidth={2} />
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-ink dark:text-white">
              Application On Hold
            </span>
            <span className="text-xs text-gray-500 dark:text-[#B5B5B5]">
              Tracking is currently paused. Update your status whenever you are ready to resume.
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {TRACKER_STAGES.map((stageLabel, index) => {
          const isDecisionStage = index === TRACKER_STAGES.length - 1;

          let state = "upcoming";
          if (isApproved) {
            state = "completed";
          } else if (isRejected) {
            if (isDecisionStage) state = "rejected";
            else state = "past-muted";
          } else if (isOnHold) {
            state = "paused";
          } else if (meta.stageIndex !== null) {
            if (index < meta.stageIndex) state = "completed";
            else if (index === meta.stageIndex) state = "current";
          }

          return (
            <div
              key={stageLabel}
              className={cn(
                "flex flex-col gap-2 rounded-xl border p-3 transition-colors",
                state === "completed" &&
                  "border-brand-200 bg-brand-25/60 dark:border-brand-600/30 dark:bg-brand-600/10",
                state === "current" &&
                  "border-brand-600 bg-white shadow-soft dark:border-brand-500 dark:bg-[#111111]",
                state === "rejected" &&
                  "border-gray-300 bg-gray-100/80 dark:border-white/20 dark:bg-white/[0.06]",
                (state === "upcoming" || state === "paused" || state === "past-muted") &&
                  "border-gray-100 bg-gray-50/40 dark:border-white/[0.06] dark:bg-white/[0.02]"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold tabular-mono",
                    state === "completed" && "bg-brand-800 text-white",
                    state === "current" &&
                      "border-2 border-brand-700 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-600/20 dark:text-brand-300",
                    state === "rejected" &&
                      "bg-ink text-white dark:bg-white dark:text-ink",
                    (state === "upcoming" || state === "paused" || state === "past-muted") &&
                      "bg-gray-200/80 text-gray-500 dark:bg-white/[0.08] dark:text-[#8A8A8A]"
                  )}
                >
                  {state === "completed" ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                  ) : state === "rejected" ? (
                    <XCircle className="h-3.5 w-3.5" strokeWidth={2.2} />
                  ) : (
                    index + 1
                  )}
                </span>

                {state === "current" && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-400">
                    Current
                  </span>
                )}
              </div>

              <span
                className={cn(
                  "text-xs font-semibold leading-snug",
                  state === "completed" || state === "current" || state === "rejected"
                    ? "text-ink dark:text-white"
                    : "text-gray-400 dark:text-[#8A8A8A]"
                )}
              >
                {stageLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export { ApplicationProgressTracker };
