import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FileCheck2,
  FileText,
  Globe,
  Info,
  Landmark,
  Layers,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SchemeResultCard } from "@/components/shared/SchemeResultCard";
import { EligibilityExplanationPanel } from "@/components/ai/EligibilityExplanationPanel";
import { cn } from "@/lib/utils";

function getStatusBadgeProps(status) {
  if (status === "Active") {
    return {
      variant: "soft",
      className: "border-brand-300/60 dark:border-brand-500/30",
    };
  }
  if (status === "Upcoming") {
    return {
      variant: "outline",
      className: "border-brand-300 text-brand-700 dark:border-brand-500/40 dark:text-brand-400",
    };
  }
  return {
    variant: "outline",
    className: "border-gray-300 text-gray-500 dark:border-white/15 dark:text-[#8A8A8A]",
  };
}

/**
 * 1. Scheme Header
 */
function SchemeDetailHeader({ normalized }) {
  const statusProps = getStatusBadgeProps(normalized.applicationInfo.status);

  return (
    <div className="flex flex-col gap-6 border-b border-gray-100 pb-8 dark:border-white/[0.06]">
      <div className="flex items-start gap-4 sm:gap-5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
          <FileText className="h-6 w-6" strokeWidth={2} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {normalized.categories.map((cat) => (
              <Badge key={cat} variant="outline" size="sm">
                {cat}
              </Badge>
            ))}

            <Badge variant={statusProps.variant} size="sm" className={statusProps.className}>
              {normalized.applicationInfo.status}
            </Badge>

            {normalized.governmentLevel && (
              <Badge variant="outline" size="sm">
                <Landmark className="h-3 w-3" />
                {normalized.governmentLevel}
              </Badge>
            )}

            {normalized.applicationInfo.verificationStatus === "verified" && (
              <Badge variant="soft" size="sm">
                <ShieldCheck className="h-3 w-3" />
                Source Verified
              </Badge>
            )}
          </div>

          <h1 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            {normalized.name}
          </h1>

          {normalized.department && (
            <div className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-[#B5B5B5]">
              <Building2 className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" strokeWidth={2} />
              <span>{normalized.department}</span>
            </div>
          )}

          {normalized.shortDescription && (
            <p className="max-w-2xl text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              {normalized.shortDescription}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 2. Overview
 */
function SchemeOverviewSection({ overview }) {
  if (!overview || (overview.paragraphs.length === 0 && overview.highlights.length === 0)) {
    return null;
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-display text-xl font-semibold text-ink dark:text-white">
        Overview
      </h2>
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
        {overview.paragraphs.map((para, idx) => (
          <p
            key={idx}
            className="text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
          >
            {para}
          </p>
        ))}

        {overview.highlights.length > 0 && (
          <ul className="mt-1 flex flex-col gap-2 border-t border-gray-100 pt-3 dark:border-white/[0.06]">
            {overview.highlights.map((point, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
              >
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-400" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/**
 * 3. Key Benefits
 */
function SchemeBenefitsSection({ benefits, tierBenefits }) {
  if ((!benefits || benefits.length === 0) && (!tierBenefits || tierBenefits.length === 0)) {
    return null;
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-display text-xl font-semibold text-ink dark:text-white">
        Key Benefits
      </h2>

      {benefits.length > 0 && (
        <div
          className={cn(
            "grid grid-cols-1 gap-3.5",
            benefits.length > 1 && "sm:grid-cols-2"
          )}
        >
          {benefits.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2 rounded-2xl border border-gray-100 bg-gray-50/60 p-5 dark:border-white/[0.06] dark:bg-white/[0.03]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">
                  {item.type}
                </span>
                <Layers className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" strokeWidth={2} />
              </div>
              <h3 className="font-display text-sm font-semibold text-ink dark:text-white">
                {item.title}
              </h3>
              <p className="text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      )}

      {tierBenefits && tierBenefits.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-ink dark:text-white">
            Benefit Tiers by Income Group
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {tierBenefits.map((tier) => (
              <div
                key={tier.id}
                className="flex flex-col gap-1.5 rounded-xl border border-gray-100 bg-white p-4 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
              >
                <Badge variant="soft" size="sm" className="w-fit">
                  {tier.label}
                </Badge>
                {tier.incomeRange && (
                  <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
                    {tier.incomeRange}
                  </span>
                )}
                {tier.benefit && (
                  <p className="text-xs font-semibold leading-relaxed text-ink dark:text-white">
                    {tier.benefit}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * 4. Eligibility Criteria + AI Explanation trigger
 */
function SchemeEligibilitySection({
  eligibility,
  aiExplanation,
  explainingAi,
  onExplainEligibility,
}) {
  const hasStructured = eligibility.criteria.length > 0;
  const hasAdditional = eligibility.additionalConditions.length > 0;
  const hasExclusions = eligibility.exclusions.length > 0;
  const hasOrBranches = eligibility.orBranches.length > 0;
  const hasUnverified = eligibility.unverifiedConditions.length > 0;

  return (
    <section id="eligibility-section" className="flex flex-col gap-5">
      <h2 className="font-display text-xl font-semibold text-ink dark:text-white">
        Eligibility Criteria
      </h2>

      {hasStructured && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {eligibility.criteria.map((item) => (
            <div
              key={item.key}
              className="flex items-start gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3.5 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400"
                strokeWidth={2}
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
                  {item.label}
                </span>
                <span className="text-sm font-medium leading-snug text-ink dark:text-white">
                  {item.value}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {hasOrBranches && (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-gray-100 bg-gray-50/50 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-[#8A8A8A]">
            Qualifying Pathways (Any One Applies)
          </span>
          <ul className="flex flex-col gap-2">
            {eligibility.orBranches.map((branch, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
                <span>{branch.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasAdditional && (
        <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-5 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
          <h3 className="text-sm font-semibold text-ink dark:text-white">
            Applicable Conditions
          </h3>
          <ul className="flex flex-col gap-2.5">
            {eligibility.additionalConditions.map((cond, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400"
                  strokeWidth={2}
                />
                <span>{cond}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasExclusions && (
        <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-gray-50/60 p-5 dark:border-white/[0.08] dark:bg-white/[0.03]">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink dark:text-white">
            <XCircle className="h-4 w-4 text-gray-500 dark:text-[#B5B5B5]" strokeWidth={2} />
            Exclusions (Who Is Not Eligible)
          </h3>
          <ul className="flex flex-col gap-2">
            {eligibility.exclusions.map((excl, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
              >
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gray-400 dark:bg-[#8A8A8A]" />
                <span>{excl}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasUnverified && (
        <div className="flex flex-col gap-2 rounded-2xl border border-brand-200 bg-brand-25/50 p-4 dark:border-brand-600/30 dark:bg-brand-600/10">
          <span className="flex items-center gap-2 text-xs font-semibold text-brand-800 dark:text-brand-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Manual / Official Verification Conditions
          </span>
          <ul className="flex flex-col gap-1.5">
            {eligibility.unverifiedConditions.map((item, idx) => (
              <li
                key={idx}
                className="text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
              >
                • {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Understand Your Eligibility AI Trigger */}
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-gray-50/50 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06] dark:bg-white/[0.03]">
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-ink dark:text-white">
            <ClaimItAiIcon className="h-4 w-4 text-brand-700 dark:text-brand-400" />
            Understand Your Eligibility
          </span>
          <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
            Get a personalized breakdown against your profile and see any manual verification rules.
          </span>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={explainingAi}
          onClick={onExplainEligibility}
          className="shrink-0"
        >
          <ClaimItAiIcon className="h-3.5 w-3.5" />
          {explainingAi
            ? "Analyzing..."
            : aiExplanation
            ? "Refresh AI Explanation"
            : "Explain My Eligibility with AI"}
        </Button>
      </div>

      {aiExplanation && <EligibilityExplanationPanel explanation={aiExplanation} />}
    </section>
  );
}

/**
 * 5. Required Documents
 */
function SchemeDocumentsSection({ documentsData, applicationPortal }) {
  const { documents, hasVerifiedDocuments, unavailableMessage } = documentsData;
  const hasConditional = documents.some((d) => d.isConditional);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-semibold text-ink dark:text-white">
          Required Documents
        </h2>
        {hasVerifiedDocuments && (
          <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
            {documents.length} document{documents.length === 1 ? "" : "s"} listed
            {hasConditional ? " · includes conditional items" : ""}
          </span>
        )}
      </div>

      {hasVerifiedDocuments ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className={cn(
                "flex items-start justify-between gap-3 rounded-xl border px-4 py-3.5",
                doc.isConditional
                  ? "border-dashed border-gray-200 bg-gray-50/40 dark:border-white/[0.1] dark:bg-white/[0.02]"
                  : "border-gray-100 bg-gray-50/60 dark:border-white/[0.06] dark:bg-white/[0.04]"
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                {doc.isConditional ? (
                  <FileText
                    className="mt-0.5 h-4 w-4 shrink-0 text-gray-400 dark:text-[#8A8A8A]"
                    strokeWidth={2}
                  />
                ) : (
                  <FileCheck2
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400"
                    strokeWidth={2}
                  />
                )}
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium leading-snug text-ink dark:text-white">
                    {doc.name}
                  </span>
                  {doc.note && (
                    <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                      {doc.note}
                    </span>
                  )}
                </div>
              </div>

              <Badge
                variant={doc.isConditional ? "outline" : "soft"}
                size="sm"
                className="shrink-0"
              >
                {doc.requirementType}
              </Badge>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-gray-200 bg-gray-50/50 p-5 sm:flex-row sm:items-center dark:border-white/[0.1] dark:bg-white/[0.02]">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-400" strokeWidth={2} />
            <p className="text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
              {unavailableMessage}
            </p>
          </div>
          {applicationPortal && (
            <Button
              as="a"
              href={applicationPortal}
              target="_blank"
              rel="noopener noreferrer"
              variant="outline"
              size="sm"
              className="shrink-0"
            >
              Official Portal
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * 6. How to Apply
 */
function SchemeHowToApplySection({ howToApply }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-semibold text-ink dark:text-white">
          How to Apply
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {howToApply.onlineAvailable && (
            <Badge variant="soft" size="sm">
              <Globe className="h-3 w-3" />
              Online Process
            </Badge>
          )}
          {howToApply.offlineAvailable && (
            <Badge variant="outline" size="sm">
              <Building2 className="h-3 w-3" />
              Offline / CSC Available
            </Badge>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
        <ol className="flex flex-col gap-3.5">
          {howToApply.steps.map((step, idx) => (
            <li key={idx} className="flex items-start gap-3.5">
              <span className="tabular-mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                {idx + 1}
              </span>
              <span className="pt-0.5 text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                {step}
              </span>
            </li>
          ))}
        </ol>

        {(howToApply.applicationPortal || howToApply.officialWebsite) && (
          <div className="flex flex-wrap items-center gap-3 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
            {howToApply.applicationPortal && (
              <Button
                as="a"
                href={howToApply.applicationPortal}
                target="_blank"
                rel="noopener noreferrer"
                size="sm"
              >
                Open Application Portal
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            )}
            {howToApply.officialWebsite &&
              howToApply.officialWebsite !== howToApply.applicationPortal && (
                <Button
                  as="a"
                  href={howToApply.officialWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="outline"
                  size="sm"
                >
                  Official Scheme Website
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              )}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * 7. Application Information & 8. User Actions Sidebar
 */
function SchemeSidebar({
  normalized,
  trackedClaim,
  bookmarked,
  saving,
  explainingAi,
  onOpenTrackDialog,
  onBookmark,
  onExplainEligibility,
}) {
  const { applicationInfo, documents, officialLinks } = normalized;

  return (
    <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
      <Card className="liquid-glass-surface flex flex-col gap-5 rounded-3xl p-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
            Estimated Benefit
          </span>
          <span className="font-display text-lg font-semibold leading-snug text-ink dark:text-white">
            {normalized.estimatedBenefit}
          </span>
        </div>

        {/* 7. Application Information */}
        <div className="flex flex-col gap-4 border-t border-gray-100 pt-5 dark:border-white/[0.06]">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
            Application Information
          </span>

          <div className="grid grid-cols-2 gap-4">
            {applicationInfo.status && (
              <SidebarStat
                icon={CalendarClock}
                label="Application Status"
                value={applicationInfo.status}
              />
            )}

            <SidebarStat
              icon={FileText}
              label="Documents"
              value={
                documents.hasVerifiedDocuments
                  ? `${documents.documents.length} listed`
                  : "Not yet verified"
              }
            />

            {applicationInfo.processingTime && (
              <SidebarStat
                icon={Clock}
                label="Processing Duration"
                value={applicationInfo.processingTime}
                full
              />
            )}

            {(applicationInfo.startDate || applicationInfo.endDate) && (
              <SidebarStat
                icon={Calendar}
                label="Important Dates"
                value={
                  applicationInfo.startDate && applicationInfo.endDate
                    ? `${applicationInfo.startDate} – ${applicationInfo.endDate}`
                    : applicationInfo.endDate
                    ? `Closes ${applicationInfo.endDate}`
                    : `Opened ${applicationInfo.startDate}`
                }
                full
              />
            )}

            {applicationInfo.department && (
              <SidebarStat
                icon={Building2}
                label="Implementing Dept."
                value={applicationInfo.department}
                full
              />
            )}
          </div>

          {applicationInfo.sourceUrl && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50/70 px-3.5 py-2.5 text-xs dark:border-white/[0.06] dark:bg-white/[0.03]">
              <span className="flex items-center gap-1.5 text-gray-500 dark:text-[#8A8A8A]">
                <Info className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                {applicationInfo.verifiedDate
                  ? `Verified ${applicationInfo.verifiedDate}`
                  : "Official Reference"}
              </span>
              <a
                href={applicationInfo.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline dark:text-brand-400"
              >
                Source
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>

        {/* 8. User Actions */}
        <div className="flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-white/[0.06]">
          {trackedClaim ? (
            <Button as={Link} to={`/my-claims/${trackedClaim._id}`} className="w-full">
              <ClipboardList className="h-4 w-4" strokeWidth={2} />
              View Application Tracker
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" onClick={onOpenTrackDialog} className="w-full">
              <ClipboardList className="h-4 w-4" strokeWidth={2} />
              Start Tracking Application
            </Button>
          )}

          {officialLinks.applicationPortal && (
            <Button
              as="a"
              href={officialLinks.applicationPortal}
              target="_blank"
              rel="noopener noreferrer"
              variant="secondary"
              className="w-full"
            >
              Open Official Portal
              <ExternalLink className="h-4 w-4" />
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={onBookmark}
            disabled={saving}
            aria-pressed={bookmarked}
          >
            <Bookmark
              className="h-4 w-4"
              strokeWidth={2}
              fill={bookmarked ? "currentColor" : "none"}
            />
            {bookmarked ? "Saved in My Schemes" : "Save for Later"}
          </Button>

          <Button
            type="button"
            variant="ghost"
            className="w-full"
            disabled={explainingAi}
            onClick={onExplainEligibility}
          >
            <ClaimItAiIcon className="h-4 w-4 text-brand-600 dark:text-brand-400" />
            {explainingAi ? "Analyzing Eligibility..." : "Explain My Eligibility with AI"}
          </Button>
        </div>
      </Card>
    </aside>
  );
}

function SidebarStat({ icon: Icon, label, value, full = false }) {
  return (
    <div className={full ? "col-span-2 flex flex-col gap-1" : "flex flex-col gap-1"}>
      <span className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">
        <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        {label}
      </span>
      <span className="text-sm font-semibold leading-snug text-ink dark:text-white">
        {value}
      </span>
    </div>
  );
}

/**
 * Related Schemes section using the standardized benefit-only SchemeResultCard.
 */
function RelatedSchemesSection({ schemes }) {
  if (!schemes || schemes.length === 0) return null;

  return (
    <section className="flex flex-col gap-6 border-t border-gray-100 pt-10 dark:border-white/[0.06]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink dark:text-white">
            Related Schemes
          </h2>
          <p className="text-sm text-gray-500 dark:text-[#8A8A8A]">
            Other verified schemes in a similar category you may want to explore.
          </p>
        </div>
        <Button as={Link} to="/discover" variant="ghost" size="sm">
          Browse all
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {schemes.map((s) => (
          <SchemeResultCard
            key={s._id}
            schemeId={s._id}
            title={s.name}
            category={s.category}
            description={s.description?.shortDescription}
            benefit={s.estimatedBenefit}
          />
        ))}
      </div>
    </section>
  );
}

export {
  SchemeDetailHeader,
  SchemeOverviewSection,
  SchemeBenefitsSection,
  SchemeEligibilitySection,
  SchemeDocumentsSection,
  SchemeHowToApplySection,
  SchemeSidebar,
  RelatedSchemesSection,
};
