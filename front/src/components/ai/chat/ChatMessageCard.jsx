import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  Info,
  Scale,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { COMPATIBILITY_META, getFallbackNotice } from "@/lib/ai";
import { cn } from "@/lib/utils";

function ChatMessageCard({ message, onFollowUpClick }) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="flex justify-end"
      >
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-800 px-4 py-3 text-sm leading-relaxed text-white shadow-soft sm:max-w-[75%]">
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </motion.div>
    );
  }

  const meta = message.metadata || {};
  const schemes = meta.schemes || [];
  const comparison = meta.comparison || null;
  const eligibilitySummary = meta.eligibilitySummary || null;
  const documentChecklist = meta.documentChecklist || null;
  const claimsSummary = meta.claimsSummary || null;
  const followUpSuggestions = meta.followUpSuggestions || [];

  const fallbackNotice = meta.fallbackUsed
    ? getFallbackNotice(meta.fallbackReason || "ai_unavailable", "guidance")
    : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="flex items-start gap-3"
    >
      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
        <ClaimItAiIcon className="h-4 w-4" strokeWidth={2} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3.5 rounded-2xl rounded-tl-md border border-gray-100 bg-white p-4 shadow-soft sm:p-5 dark:border-white/[0.06] dark:bg-[#0A0A0A] dark:shadow-soft-dark">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant={meta.aiUsed ? "soft" : "outline"} size="sm">
            {meta.aiUsed ? "AI Assisted" : "Deterministic Guidance"}
          </Badge>
        </div>

        {/* Fallback / Status Notice */}
        {fallbackNotice && (
          <div className="flex items-start gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#B5B5B5]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" />
            <span>{fallbackNotice}</span>
          </div>
        )}

        {/* Main Reply Text */}
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink dark:text-white">
          {message.content}
        </div>

        {/* Eligibility Summary Card */}
        {eligibilitySummary && (
          <div className="flex flex-col gap-3 rounded-xl border border-brand-100 bg-brand-25/50 p-4 dark:border-brand-600/25 dark:bg-brand-600/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink dark:text-white">
                Eligibility Check: {eligibilitySummary.schemeName}
              </span>
              <CompatibilityBadge label={eligibilitySummary.eligibilityCompatibility} />
            </div>

            {eligibilitySummary.matchedCriteria?.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-ink dark:text-white">
                  Matched Conditions
                </span>
                {eligibilitySummary.matchedCriteria.map((c, idx) => (
                  <p key={idx} className="flex items-start gap-1.5 text-xs text-gray-600 dark:text-[#B5B5B5]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" />
                    <span>{c}</span>
                  </p>
                ))}
              </div>
            )}

            {eligibilitySummary.unmatchedCriteria?.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-ink dark:text-white">
                  Unmatched Conditions
                </span>
                {eligibilitySummary.unmatchedCriteria.map((c, idx) => (
                  <p key={idx} className="flex items-start gap-1.5 text-xs text-gray-600 dark:text-[#B5B5B5]">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-500" />
                    <span>{c}</span>
                  </p>
                ))}
              </div>
            )}

            {eligibilitySummary.missingInformation?.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs dark:bg-[#111111]">
                <span className="flex items-center gap-1.5 text-gray-600 dark:text-[#B5B5B5]">
                  <AlertCircle className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400" />
                  Missing profile info:{" "}
                  <strong className="text-ink dark:text-white">
                    {eligibilitySummary.missingInformation.join(", ")}
                  </strong>
                </span>
                <Link
                  to="/profile"
                  className="font-semibold text-brand-700 hover:underline dark:text-brand-400"
                >
                  Update Profile
                </Link>
              </div>
            )}

            {eligibilitySummary.manualVerificationConditions?.length > 0 && (
              <div className="flex flex-col gap-1 rounded-lg bg-white px-3 py-2 text-xs dark:bg-[#111111]">
                <span className="flex items-center gap-1.5 font-semibold text-brand-800 dark:text-brand-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Requires Manual / Official Verification
                </span>
                {eligibilitySummary.manualVerificationConditions.map((cond, idx) => (
                  <p key={idx} className="text-gray-600 dark:text-[#B5B5B5]">
                    • {cond}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Document Guidance Card */}
        {documentChecklist &&
          (documentChecklist.documents?.length > 0 ||
            documentChecklist.unverifiedRequirements?.length > 0) && (() => {
            const officialDocs = (documentChecklist.documents || []).filter(
              (d) => !d.isConditional
            );
            const conditionalDocs = (documentChecklist.documents || []).filter(
              (d) => d.isConditional
            );
            const guidanceItems = (documentChecklist.documents || []).filter(
              (d) => d.preparationGuidance
            );

            return (
              <div className="flex flex-col gap-3.5 rounded-xl border border-gray-100 bg-gray-50/70 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white">
                    <FileCheck2 className="h-4 w-4 text-brand-700 dark:text-brand-400" />
                    Document Guide — {documentChecklist.schemeName}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {documentChecklist.verificationStatus && (
                      <Badge
                        variant={
                          documentChecklist.verificationStatus === "verified"
                            ? "soft"
                            : "outline"
                        }
                        size="sm"
                      >
                        {documentChecklist.verificationStatus === "verified"
                          ? "Source Verified"
                          : `Verification: ${documentChecklist.verificationStatus}`}
                      </Badge>
                    )}
                    {documentChecklist.isTracked && (
                      <Badge variant="soft" size="sm">
                        Synced with My Claims
                      </Badge>
                    )}
                  </div>
                </div>

                {/* 1. Officially Listed Required Documents */}
                {officialDocs.length > 0 && (
                  <div className="space-y-2">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-[#8A8A8A]">
                      Officially Listed Required Documents
                    </span>
                    <div className="space-y-2">
                      {officialDocs.map((doc, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-gray-100 bg-white p-3 dark:border-white/[0.06] dark:bg-[#111111]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink dark:text-white">
                              {doc.name}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Badge variant="soft" size="sm">
                                Official List
                              </Badge>
                              {doc.checklistStatus && (
                                <Badge
                                  variant={
                                    doc.checklistStatus === "Submitted"
                                      ? "solid"
                                      : doc.checklistStatus === "Ready"
                                      ? "soft"
                                      : "outline"
                                  }
                                  size="sm"
                                >
                                  {doc.checklistStatus}
                                </Badge>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 text-xs text-gray-600 dark:text-[#B5B5B5]">
                            {doc.purpose}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Conditional Documents */}
                {conditionalDocs.length > 0 && (
                  <div className="space-y-2">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-[#8A8A8A]">
                      Conditional Documents (If Applicable)
                    </span>
                    <div className="space-y-2">
                      {conditionalDocs.map((doc, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-dashed border-gray-200 bg-white p-3 dark:border-white/[0.1] dark:bg-[#111111]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink dark:text-white">
                              {doc.name}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Badge variant="outline" size="sm">
                                Conditional
                              </Badge>
                              {doc.checklistStatus && (
                                <Badge variant="outline" size="sm">
                                  {doc.checklistStatus}
                                </Badge>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 text-xs text-gray-600 dark:text-[#B5B5B5]">
                            {doc.purpose}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3. General Preparation Guidance (ClaimIt Tips Only) */}
                {guidanceItems.length > 0 && (
                  <div className="rounded-lg border border-gray-200 bg-white/80 p-3 text-xs dark:border-white/[0.08] dark:bg-[#111111]/80">
                    <span className="block font-semibold text-ink dark:text-white">
                      General Preparation Guidance (Informational Only)
                    </span>
                    <ul className="mt-1.5 space-y-1 text-[11px] text-gray-600 dark:text-[#B5B5B5]">
                      {guidanceItems.map((doc, idx) => (
                        <li key={idx}>
                          <strong className="font-medium text-ink dark:text-white">
                            {doc.name}:
                          </strong>{" "}
                          {doc.preparationGuidance}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* 4. Unverified / Additional Requirements */}
                {documentChecklist.unverifiedRequirements?.length > 0 && (
                  <div className="rounded-lg border border-gray-200 bg-white p-3 text-xs dark:border-white/[0.08] dark:bg-[#111111]">
                    <span className="block font-semibold text-brand-800 dark:text-brand-300">
                      Unverified / Additional Requirements to Confirm Officially
                    </span>
                    <ul className="mt-1 space-y-1 text-gray-600 dark:text-[#B5B5B5]">
                      {documentChecklist.unverifiedRequirements.map((reqText, idx) => (
                        <li key={idx}>• {reqText}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {documentChecklist.generalGuidanceDisclaimer && (
                  <p className="text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                    {documentChecklist.generalGuidanceDisclaimer}
                  </p>
                )}
              </div>
            );
          })()}

        {/* My Claims Summary Card */}
        {claimsSummary && claimsSummary.claims?.length > 0 && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-gray-100 bg-gray-50/70 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white">
              <ClipboardList className="h-4 w-4 text-brand-700 dark:text-brand-400" />
              Your Tracked Applications ({claimsSummary.totalTracked})
            </span>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {claimsSummary.claims.map((c) => (
                <div
                  key={c.claimId}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-gray-100 bg-white p-3 dark:border-white/[0.06] dark:bg-[#111111]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-ink dark:text-white">
                        {c.schemeName}
                      </span>
                      <Badge variant="soft" size="sm" className="shrink-0">
                        {c.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                      Documents: {c.preparedCount}/{c.totalDocuments} ready
                      {c.pendingDocuments?.length > 0
                        ? ` · Pending: ${c.pendingDocuments.join(", ")}`
                        : ""}
                    </p>
                  </div>

                  <Link
                    to={`/my-claims/${c.claimId}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400"
                  >
                    Open Tracker
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Scheme Comparison Card */}
        {comparison && comparison.schemes?.length > 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white">
                <Scale className="h-4 w-4 text-brand-700 dark:text-brand-400" />
                Scheme Comparison
              </span>
              {comparison.missingSchemes?.length > 0 && (
                <span className="text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                  Not in database: {comparison.missingSchemes.join(", ")}
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-white/[0.08]">
                    <th className="py-2 pr-3 font-semibold text-gray-500 dark:text-[#8A8A8A]">
                      Attribute
                    </th>
                    {comparison.schemes.map((s) => (
                      <th
                        key={s.schemeId}
                        className="py-2 px-3 font-semibold text-ink dark:text-white"
                      >
                        {s.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/[0.06]">
                  <ComparisonRow label="Benefits" items={comparison.schemes.map((s) => s.benefits)} />
                  <ComparisonRow label="Eligibility" items={comparison.schemes.map((s) => s.eligibility)} />
                  <ComparisonRow label="Conditions" items={comparison.schemes.map((s) => s.targetBeneficiaries)} />
                  <ComparisonRow
                    label="Required Docs"
                    items={comparison.schemes.map((s) => s.requiredDocuments.join(", "))}
                  />
                  <ComparisonRow
                    label="Status"
                    items={comparison.schemes.map((s) =>
                      s.closedReason
                        ? `${s.applicationStatus} — ${s.closedReason}`
                        : s.applicationStatus
                    )}
                  />
                  <ComparisonRow
                    label="Verification"
                    items={comparison.schemes.map((s) =>
                      s.verificationStatus === "verified"
                        ? "Source Verified"
                        : `Unverified / ${s.verificationStatus || "unverified"}`
                    )}
                  />
                  <ComparisonRow
                    label="Procedure"
                    items={comparison.schemes.map((s) => s.applicationProcedure)}
                  />
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Structured Scheme Cards */}
        {schemes.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {schemes.map((s) => (
              <div
                key={s.schemeId}
                className="flex flex-col justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/50 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="font-display text-sm font-semibold text-ink dark:text-white">
                        {s.name}
                      </h4>
                      <span className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                        <Building2 className="h-3 w-3 shrink-0" />
                        <span className="truncate">{s.department}</span>
                      </span>
                    </div>
                    <CompatibilityBadge label={s.eligibilityCompatibility} />
                  </div>

                  {s.shortDescription && (
                    <p className="line-clamp-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      {s.shortDescription}
                    </p>
                  )}

                  <div className="min-w-0 rounded-lg bg-white px-3 py-2 dark:bg-[#111111]">
                    <span className="block text-[10px] font-medium uppercase tracking-wide text-gray-400">
                      Benefit
                    </span>
                    <span
                      title={s.estimatedBenefit}
                      className="mt-0.5 line-clamp-2 break-words text-xs font-semibold text-ink dark:text-white"
                    >
                      {s.estimatedBenefit}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline" size="sm">
                      Status: {s.availabilityStatus}
                    </Badge>
                    {s.verificationStatus && (
                      <Badge
                        variant={s.verificationStatus === "verified" ? "soft" : "outline"}
                        size="sm"
                      >
                        {s.verificationStatus === "verified"
                          ? "Source Verified"
                          : `Verification: ${s.verificationStatus}`}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-2.5 dark:border-white/[0.06]">
                  <Button
                    as={Link}
                    to={`/schemes/${s.schemeId}`}
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                  >
                    View Scheme
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                  {(s.applicationPortal || s.officialWebsite) && (
                    <Button
                      as="a"
                      href={s.applicationPortal || s.officialWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      variant="outline"
                      size="sm"
                    >
                      Official Source
                      <ExternalLink className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Follow-up Suggestions */}
        {followUpSuggestions.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {followUpSuggestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onFollowUpClick?.(q)}
                className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-600 transition-colors hover:border-brand-300 hover:bg-brand-25 hover:text-brand-800 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#B5B5B5] dark:hover:border-brand-500/40 dark:hover:text-brand-300"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Disclaimer */}
        <p className="border-t border-gray-100 pt-2 text-[11px] leading-relaxed text-gray-400 dark:border-white/[0.06] dark:text-[#8A8A8A]">
          {meta.disclaimer ||
            "ClaimIt AI provides informational guidance only. Final eligibility and application decisions are determined by the relevant government department."}
        </p>
      </div>
    </motion.div>
  );
}

function CompatibilityBadge({ label }) {
  const compat =
    COMPATIBILITY_META[label] || COMPATIBILITY_META["Potentially Eligible"];
  const Icon = compat.icon;
  return (
    <Badge
      variant={compat.badgeVariant}
      size="sm"
      className={cn("shrink-0", compat.badgeClass)}
    >
      <Icon className="h-3 w-3" />
      {label}
    </Badge>
  );
}

function ComparisonRow({ label, items }) {
  return (
    <tr>
      <td className="py-2 pr-3 align-top font-semibold text-gray-500 dark:text-[#8A8A8A]">
        {label}
      </td>
      {items.map((val, idx) => (
        <td
          key={idx}
          className="py-2 px-3 align-top text-gray-700 dark:text-[#B5B5B5]"
        >
          {val || "Not specified"}
        </td>
      ))}
    </tr>
  );
}

export { ChatMessageCard };
