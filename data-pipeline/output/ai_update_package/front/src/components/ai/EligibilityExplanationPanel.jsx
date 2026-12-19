import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Info,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Badge } from "@/components/ui/Badge";
import { COMPATIBILITY_META, getFallbackNotice } from "@/lib/ai";
import { cn } from "@/lib/utils";

function EligibilityExplanationPanel({ explanation }) {
  if (!explanation) return null;

  const meta =
    COMPATIBILITY_META[explanation.eligibilityCompatibility] ||
    COMPATIBILITY_META["Potentially Eligible"];
  const StatusIcon = meta.icon;
  const fallbackNotice = explanation.fallbackUsed
    ? getFallbackNotice(explanation.fallbackReason)
    : null;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-brand-100 bg-brand-25/50 p-5 dark:border-brand-600/25 dark:bg-brand-600/[0.08]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-brand-800 dark:text-brand-300">
          <ClaimItAiIcon className="h-4 w-4" strokeWidth={2} />
          <span>
            {explanation.aiUsed
              ? "AI Eligibility Explanation"
              : "Rule-Based Eligibility Explanation"}
          </span>
        </div>

        <Badge
          variant={meta.badgeVariant}
          size="sm"
          className={cn(meta.badgeClass)}
        >
          <StatusIcon className="h-3 w-3" strokeWidth={2} />
          {explanation.eligibilityCompatibility}
        </Badge>
      </div>

      {fallbackNotice && (
        <div className="flex items-start gap-2 rounded-xl border border-gray-200 bg-white/80 px-3 py-2 text-xs text-gray-600 dark:border-white/[0.08] dark:bg-[#111111] dark:text-[#B5B5B5]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" />
          <span>{fallbackNotice}</span>
        </div>
      )}

      {/* Summary & Suitability */}
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold leading-relaxed text-ink dark:text-white">
          {explanation.summary}
        </p>
        {explanation.suitabilityReason && (
          <p className="text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
            {explanation.suitabilityReason}
          </p>
        )}
      </div>

      {/* Matched & Unmatched Criteria */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {explanation.matchedCriteria?.length > 0 && (
          <div className="flex flex-col gap-2 rounded-xl border border-gray-100 bg-white p-3.5 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
            <span className="text-xs font-semibold text-ink dark:text-white">
              Matched Criteria
            </span>
            <ul className="flex flex-col gap-1.5">
              {explanation.matchedCriteria.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {explanation.unmatchedCriteria?.length > 0 && (
          <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
            <span className="text-xs font-semibold text-ink dark:text-white">
              Unmatched Criteria
            </span>
            <ul className="flex flex-col gap-1.5">
              {explanation.unmatchedCriteria.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
                >
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-500 dark:text-gray-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Missing Information */}
      {explanation.missingInformation?.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white">
              <AlertCircle className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400" />
              Missing Profile Information
            </span>
            <Link
              to="/profile"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400"
            >
              Update Profile
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <p className="text-xs text-gray-600 dark:text-[#B5B5B5]">
            Needed to complete checks:{" "}
            <span className="font-medium text-ink dark:text-white">
              {explanation.missingInformation.join(", ")}
            </span>
          </p>
        </div>
      )}

      {/* Manual Verification Requirements */}
      {explanation.verificationRequirements?.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-brand-200 bg-white p-3.5 dark:border-brand-600/30 dark:bg-[#0A0A0A]">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-brand-800 dark:text-brand-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            Conditions Requiring Official / Manual Verification
          </span>
          <ul className="flex flex-col gap-1.5">
            {explanation.verificationRequirements.map((cond, idx) => (
              <li
                key={idx}
                className="text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
              >
                • {cond}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Recommended Next Steps */}
      {explanation.nextSteps?.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-ink dark:text-white">
            Recommended Next Steps
          </span>
          <ul className="flex flex-col gap-1.5">
            {explanation.nextSteps.map((step, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
              >
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Safety Disclaimer */}
      <p className="border-t border-brand-100 pt-2.5 text-[11px] leading-relaxed text-gray-500 dark:border-white/[0.06] dark:text-[#8A8A8A]">
        {explanation.disclaimer ||
          "AI-generated explanations are informational only. Final eligibility and application decisions are determined by the relevant government department."}
      </p>
    </div>
  );
}

export { EligibilityExplanationPanel };
