import { Link } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  ClipboardList,
  FileCheck2,
  RefreshCw,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ProgressSteps } from "@/components/ui/ProgressSteps";
import {
  STATUS_META,
  TRACKER_STAGES,
  formatRelativeDate,
  getDocumentStats,
  normalizeClaimStatus,
} from "@/lib/claims";
import { cn } from "@/lib/utils";

function ClaimCard({ claim, onUpdateStatus }) {
  const status = normalizeClaimStatus(claim.status);
  const meta = STATUS_META[status] || STATUS_META["Planning to Apply"];
  const StatusIcon = meta.icon;

  const schemeName = claim.scheme?.name || "Government Scheme";
  const department = claim.scheme?.department || "Concerned Department";
  const benefit = claim.scheme?.estimatedBenefit || "--";
  const docStats = getDocumentStats(claim.documents || []);

  const showStageProgress = meta.stageIndex !== null;

  return (
    <Card hover className="flex flex-col justify-between gap-5 p-6">
      <div className="flex flex-col gap-4">
        {/* Header: Icon, Scheme Name, Department, Status Badge */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
              <ClipboardList className="h-5 w-5" strokeWidth={2} />
            </div>
            <div className="flex min-w-0 flex-col gap-1 pt-0.5">
              <h3 className="font-display text-base font-semibold leading-snug text-ink dark:text-white line-clamp-2">
                {schemeName}
              </h3>
              <span className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
                <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span className="truncate">{department}</span>
              </span>
            </div>
          </div>

          <Badge
            variant={meta.badgeVariant}
            size="sm"
            className={cn("shrink-0", meta.badgeClass)}
          >
            <StatusIcon className="h-3 w-3" strokeWidth={2} />
            {status}
          </Badge>
        </div>

        {/* Key Metadata: Estimated Benefit & Tracking Dates */}
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-gray-50/70 p-3.5 dark:bg-white/[0.04]">
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-medium text-gray-400 dark:text-[#8A8A8A]">
              Estimated Benefit
            </span>
            <span
              title={benefit}
              className="text-[0.8125rem] font-semibold text-ink dark:text-white line-clamp-1"
            >
              {benefit}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 text-right">
            <span className="text-[11px] font-medium text-gray-400 dark:text-[#8A8A8A]">
              Started {formatRelativeDate(claim.createdAt)}
            </span>
            <span className="text-[0.8125rem] font-medium text-gray-600 dark:text-[#B5B5B5]">
              Updated {formatRelativeDate(claim.updatedAt)}
            </span>
          </div>
        </div>

        {/* Application Stage Progress */}
        {showStageProgress ? (
          <ProgressSteps steps={TRACKER_STAGES} current={meta.stageIndex} />
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-gray-100 px-3.5 py-2.5 text-xs dark:border-white/[0.06]">
            <span className="font-medium text-gray-500 dark:text-[#8A8A8A]">
              Application Progress
            </span>
            <span className="font-semibold text-ink dark:text-white">
              {status === "On Hold" ? "Paused by you" : "Closed (Rejected)"}
            </span>
          </div>
        )}

        {/* Document Preparation Progress */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-gray-500 dark:text-[#B5B5B5]">
              <FileCheck2 className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400" strokeWidth={2} />
              Document Checklist
            </span>
            <span className="tabular-mono font-semibold text-ink dark:text-white">
              {docStats.total > 0
                ? `${docStats.preparedCount} of ${docStats.total} ready`
                : "No docs listed"}
            </span>
          </div>
          {docStats.total > 0 && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-brand-700 transition-all duration-300 dark:bg-brand-400"
                style={{ width: `${docStats.percent}%` }}
              />
            </div>
          )}
        </div>

        {/* Next Recommended Action */}
        <div className="rounded-xl bg-brand-25/70 px-3.5 py-2.5 dark:bg-brand-600/10">
          <p className="text-xs leading-relaxed text-brand-800 dark:text-brand-300">
            <span className="font-semibold">Next step: </span>
            {meta.nextAction}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-2.5 border-t border-gray-100 pt-4 sm:flex-row dark:border-white/[0.06]">
        <Button
          as={Link}
          to={`/my-claims/${claim._id}`}
          size="sm"
          className="flex-1"
        >
          View Tracker
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onUpdateStatus?.(claim)}
          className="flex-1"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Update Status
        </Button>
      </div>
    </Card>
  );
}

export { ClaimCard, STATUS_META };
