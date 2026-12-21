import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  ListFilter,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { EligibilityExplanationPanel } from "@/components/ai/EligibilityExplanationPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";
import {
  COUNT_OPTIONS,
  DEFAULT_TOP_N,
  PREFERENCE_OPTIONS,
  SCHEME_CATEGORY_OPTIONS,
  rankEligibleSchemes,
} from "@/lib/schemeRecommendations";

function formatShortDate(iso) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return null;
  }
}

function EligibleSchemeCard({
  scheme,
  rank = null,
  showRecommendationReasons = false,
  explanations,
  explainingId,
  onExplainScheme,
}) {
  const categories = Array.isArray(scheme.category)
    ? scheme.category
    : typeof scheme.category === "string" && scheme.category.trim()
      ? [scheme.category.trim()]
      : [];
  const applicableStates = Array.isArray(scheme.applicableStates)
    ? scheme.applicableStates
    : [];
  const appStatus = scheme.application?.status;
  const deadlineLabel = formatShortDate(scheme.application?.endDate);
  const recReasons = scheme.recommendationMeta?.recommendationReasons || [];

  return (
    <Card
      className={cn(
        "flex flex-col gap-4 p-6 transition-colors",
        rank === 1 &&
          showRecommendationReasons &&
          "border-brand-300 dark:border-brand-500/40"
      )}
    >
      {/* Top metadata row: rank, categories, applicability, application status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {rank !== null && (
            <Badge
              variant={rank === 1 ? "solid" : "soft"}
              size="sm"
              className="tabular-mono"
            >
              <Award className="h-3 w-3" />#{rank}
              {rank === 1 ? " Top Match" : ""}
            </Badge>
          )}
          {categories.map((cat) => (
            <Badge key={cat} variant="outline" size="sm">
              {cat}
            </Badge>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-[#8A8A8A]">
          {applicableStates.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2.5 py-0.5 dark:border-white/[0.08]">
              <MapPin className="h-3 w-3 text-brand-600 dark:text-brand-400" />
              {applicableStates.length === 1
                ? applicableStates[0]
                : `${applicableStates.length} States`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2.5 py-0.5 dark:border-white/[0.08]">
              All-India
            </span>
          )}

          {appStatus && (
            <span className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-25 px-2.5 py-0.5 text-brand-800 dark:border-brand-500/30 dark:bg-brand-600/10 dark:text-brand-300">
              {appStatus}
            </span>
          )}

          {deadlineLabel && (
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2.5 py-0.5 dark:border-white/[0.08]">
              <Clock className="h-3 w-3" />
              Closes {deadlineLabel}
            </span>
          )}
        </div>
      </div>

      {/* Scheme title & department */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
          <FileText className="h-5 w-5" />
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="font-display text-base font-semibold text-ink dark:text-white">
            {scheme.name}
          </h3>
          <p className="text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">
            {scheme.department}
          </p>
        </div>
      </div>

      {scheme.shortDescription && (
        <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
          {scheme.shortDescription}
        </p>
      )}

      {/* Deterministic recommendation reasons */}
      {showRecommendationReasons && recReasons.length > 0 && (
        <div className="rounded-xl border border-brand-100 bg-brand-25/60 p-4 dark:border-brand-600/20 dark:bg-brand-600/[0.08]">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-brand-900 dark:text-brand-300">
              Why this is recommended
              <Tooltip
                label="How recommendation ranking works"
                content="Ranked deterministically from your selected priority order and verified scheme metadata — no AI guessing or hidden weighting."
              />
            </span>
            {scheme.recommendationMeta?.benefitMeta?.comparableLabel && (
              <Badge variant="outline" size="sm" className="bg-white/70 dark:bg-white/[0.04]">
                {scheme.recommendationMeta.benefitMeta.comparableLabel}
              </Badge>
            )}
          </div>
          <ul className="flex flex-col gap-1.5">
            {recReasons.map((reason, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs leading-relaxed text-brand-900/90 dark:text-brand-200/90"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Eligibility Engine qualification reasons */}
      {scheme.reasons && scheme.reasons.length > 0 && (
        <ul className="flex flex-col gap-1.5 rounded-xl bg-gray-50/60 p-4 dark:bg-white/[0.02]">
          <p className="mb-1 text-xs font-semibold text-ink dark:text-white">
            Why you qualify:
          </p>
          {scheme.reasons.map((reason, i) => (
            <li
              key={i}
              className="flex items-start gap-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
              {reason}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06]">
        <div className="flex min-w-0 flex-col">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
            Benefit
          </span>
          <span
            title={scheme.estimatedBenefit}
            className="line-clamp-2 break-words text-sm font-semibold text-ink dark:text-white"
          >
            {scheme.estimatedBenefit}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={explainingId === scheme.schemeId}
            onClick={() => onExplainScheme(scheme.schemeId)}
          >
            <ClaimItAiIcon className="h-3.5 w-3.5" />
            {explainingId === scheme.schemeId
              ? "Explaining..."
              : explanations[scheme.schemeId]
                ? "Hide AI Explanation"
                : "Explain My Eligibility with AI"}
          </Button>
          <Button
            as={Link}
            to={`/schemes/${scheme.schemeId}`}
            variant="secondary"
            size="sm"
            className="shrink-0"
          >
            View Details <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {explanations[scheme.schemeId] && (
        <EligibilityExplanationPanel
          explanation={explanations[scheme.schemeId]}
        />
      )}
    </Card>
  );
}

function SmartRecommendationsSection({
  eligibleSchemes = [],
  userProfile = {},
  explanations = {},
  explainingId = null,
  onExplainScheme,
  eligibilityVersion = 0,
}) {
  const [draftPriorities, setDraftPriorities] = useState([]);
  const [draftTopN, setDraftTopN] = useState(DEFAULT_TOP_N);

  const [appliedConfig, setAppliedConfig] = useState(null);
  const [viewMode, setViewMode] = useState("all"); // "all" | "recommended"

  // Reset recommendation view whenever fresh eligibility results arrive so
  // stale rankings from an earlier eligibility run are never displayed.
  useEffect(() => {
    setAppliedConfig(null);
    setViewMode("all");
  }, [eligibilityVersion]);

  const categoryCounts = useMemo(() => {
    const counts = new Map();
    for (const scheme of eligibleSchemes) {
      const cats = Array.isArray(scheme.category)
        ? scheme.category
        : typeof scheme.category === "string" && scheme.category.trim()
          ? [scheme.category.trim()]
          : [];
      for (const c of cats) {
        const key = String(c).trim();
        if (key) {
          counts.set(key, (counts.get(key) || 0) + 1);
        }
      }
    }
    return counts;
  }, [eligibleSchemes]);

  const availableCategories = useMemo(() => {
    const knownSet = new Set(SCHEME_CATEGORY_OPTIONS);
    const extras = [...categoryCounts.keys()].filter((c) => !knownSet.has(c));
    return [...SCHEME_CATEGORY_OPTIONS, ...extras];
  }, [categoryCounts]);

  const rankingOutput = useMemo(() => {
    if (!appliedConfig) return null;
    return rankEligibleSchemes({
      schemes: eligibleSchemes,
      userProfile,
      priorities: appliedConfig.priorities,
      topN: appliedConfig.topN,
    });
  }, [eligibleSchemes, userProfile, appliedConfig]);

  const isDirty = useMemo(() => {
    if (!appliedConfig) return false;
    const draftIds = draftPriorities.map((p) => p.id).join("|");
    const appliedIds = appliedConfig.priorities.map((p) => p.id).join("|");
    return draftIds !== appliedIds || draftTopN !== appliedConfig.topN;
  }, [draftPriorities, draftTopN, appliedConfig]);

  if (!eligibleSchemes || eligibleSchemes.length === 0) {
    return null;
  }

  // Edge case: only 1 eligible scheme — show directly without unnecessary ranking controls.
  if (eligibleSchemes.length === 1) {
    return (
      <div className="flex flex-col gap-4">
        <EligibleSchemeCard
          scheme={eligibleSchemes[0]}
          explanations={explanations}
          explainingId={explainingId}
          onExplainScheme={onExplainScheme}
        />
      </div>
    );
  }

  function isSelected(id) {
    return draftPriorities.some((p) => p.id === id);
  }

  function togglePriorityItem(item) {
    setDraftPriorities((prev) => {
      if (prev.some((p) => p.id === item.id)) {
        return prev.filter((p) => p.id !== item.id);
      }
      return [...prev, item];
    });
  }

  function movePriority(index, delta) {
    setDraftPriorities((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function handleShowBestMatches() {
    setAppliedConfig({
      priorities: [...draftPriorities],
      topN: draftTopN,
    });
    setViewMode("recommended");
  }

  function handleResetPreferences() {
    setDraftPriorities([]);
    setDraftTopN(DEFAULT_TOP_N);
    setAppliedConfig(null);
    setViewMode("all");
  }

  const totalEligible = eligibleSchemes.length;
  const hasUserState = Boolean(
    typeof userProfile?.state === "string" && userProfile.state.trim()
  );
  const statePrioritySelected = isSelected("state_specific");

  return (
    <div className="flex flex-col gap-6">
      {/* Personalization & Priority Builder */}
      <Card className="flex flex-col gap-6 p-6 sm:p-7">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Find Your Best-Match Schemes
          </div>
          <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
            Personalize Your Recommendations
          </h2>
          <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            You qualify for {totalEligible} schemes. Choose what matters most to
            you and arrange their order — Priority #1 carries the greatest
            weight.
          </p>
        </div>

        {/* Non-category preferences */}
        <div className="flex flex-col gap-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
            General Priorities
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {PREFERENCE_OPTIONS.map((option) => {
              const selected = isSelected(option.id);
              const rankIdx = draftPriorities.findIndex(
                (p) => p.id === option.id
              );
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => togglePriorityItem(option)}
                  aria-pressed={selected}
                  className={cn(
                    "flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-all duration-150",
                    selected
                      ? "border-brand-600 bg-brand-25/80 dark:border-brand-500 dark:bg-brand-600/15"
                      : "border-gray-200 bg-white hover:border-brand-300 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:hover:border-brand-500/40"
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink dark:text-white">
                      {option.label}
                    </span>
                    {selected && (
                      <Badge variant="solid" size="sm" className="tabular-mono">
                        #{rankIdx + 1}
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs leading-relaxed text-gray-500 dark:text-[#9A9A9A]">
                    {option.description}
                  </span>
                </button>
              );
            })}
          </div>
          {statePrioritySelected && !hasUserState && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Your profile does not currently list a state. Add your state in{" "}
              <Link to="/profile" className="underline font-medium">
                Profile
              </Link>{" "}
              to apply state-specific preference scoring.
            </p>
          )}
        </div>

        {/* Category preferences (actual DB categories) */}
        <div className="flex flex-col gap-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
            Scheme Categories
          </span>
          <div className="flex flex-wrap gap-2">
            {availableCategories.map((cat) => {
              const id = `category:${cat}`;
              const selected = isSelected(id);
              const rankIdx = draftPriorities.findIndex((p) => p.id === id);
              const matchCount = categoryCounts.get(cat) || 0;

              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    togglePriorityItem({
                      id,
                      type: "category",
                      category: cat,
                      label: cat,
                    })
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-150",
                    selected
                      ? "border-brand-700 bg-brand-600 text-white"
                      : "border-gray-200 bg-white text-gray-600 hover:border-brand-300 hover:text-brand-700 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#B5B5B5] dark:hover:border-brand-500/40"
                  )}
                >
                  {selected && (
                    <span className="tabular-mono rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
                      #{rankIdx + 1}
                    </span>
                  )}
                  <span>{cat}</span>
                  <span
                    className={cn(
                      "tabular-mono text-[11px]",
                      selected ? "text-white/80" : "text-gray-400 dark:text-[#8A8A8A]"
                    )}
                  >
                    ({matchCount})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ordered Selected Priorities Queue */}
        {draftPriorities.length > 0 && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-ivory-border bg-ivory-muted/70 p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white">
                Selected Priorities (in order of importance)
                <Tooltip
                  label="Priority ordering explanation"
                  content="Priority #1 carries the greatest weight, followed by #2, #3, and so on. Use the arrow buttons to reorder."
                />
              </span>
              <span className="text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                Use arrows to reorder
              </span>
            </div>
            <ol className="flex flex-col gap-2">
              <AnimatePresence initial={false}>
                {draftPriorities.map((item, idx) => (
                  <motion.li
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ type: "spring", stiffness: 460, damping: 34 }}
                    className="flex items-center justify-between gap-3 rounded-lg border border-gray-200/80 bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="tabular-mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
                        {idx + 1}
                      </span>
                      <span className="truncate text-sm font-medium text-ink dark:text-white">
                        {item.label}
                      </span>
                      {item.type === "category" && (
                        <Badge variant="outline" size="sm">
                          Category
                        </Badge>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePriority(idx, -1)}
                        aria-label={`Move ${item.label} up`}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 dark:text-[#B5B5B5] dark:hover:bg-white/[0.08]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftPriorities.length - 1}
                        onClick={() => movePriority(idx, 1)}
                        aria-label={`Move ${item.label} down`}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 dark:text-[#B5B5B5] dark:hover:bg-white/[0.08]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePriorityItem(item)}
                        aria-label={`Remove ${item.label}`}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          </div>
        )}

        {/* Recommendation Count + Action Buttons */}
        <div className="flex flex-col gap-4 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-gray-500 dark:text-[#8A8A8A]">
              Show:
            </span>
            <SegmentedControl
              layoutId="recommendation-count-pill"
              ariaLabel="Number of recommendations"
              size="sm"
              value={draftTopN}
              onChange={setDraftTopN}
              options={COUNT_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.value === "all" ? `All (${totalEligible})` : opt.label,
              }))}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(draftPriorities.length > 0 ||
              draftTopN !== DEFAULT_TOP_N ||
              appliedConfig !== null) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetPreferences}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Preferences
              </Button>
            )}
            <Button type="button" onClick={handleShowBestMatches}>
              <ListFilter className="h-4 w-4" />
              {appliedConfig && isDirty
                ? "Update Best Matches"
                : "Show My Best Matches"}
            </Button>
          </div>
        </div>
      </Card>

      {/* View Toggle: Recommended vs All Eligible */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          layoutId="recommendation-view-pill"
          ariaLabel="Eligibility results view"
          value={viewMode}
          onChange={(nextMode) => {
            if (nextMode === "recommended" && !appliedConfig) {
              handleShowBestMatches();
            } else {
              setViewMode(nextMode);
            }
          }}
          options={[
            {
              value: "recommended",
              label: `Recommended for You${rankingOutput ? ` (${rankingOutput.returnedCount})` : ""}`,
            },
            {
              value: "all",
              label: `All Eligible Schemes (${totalEligible})`,
            },
          ]}
        />

        {viewMode === "recommended" && rankingOutput && (
          <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
            Showing {rankingOutput.returnedCount} of {rankingOutput.totalEligible}{" "}
            eligible scheme{rankingOutput.totalEligible === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {/* Recommended View */}
      {viewMode === "recommended" && rankingOutput && (
        <div className="flex flex-col gap-5">
          {!rankingOutput.hasPreferences && (
            <div className="rounded-xl border border-ivory-border bg-white px-4 py-3 text-xs leading-relaxed text-gray-600 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#B5B5B5]">
              No priorities were selected, so schemes are listed in default
              order without personalized ranking. Select one or more priorities
              above to rank schemes around your preferences.
            </div>
          )}

          {rankingOutput.hasMixedFinancialTypes && (
            <div className="rounded-xl border border-ivory-border bg-white px-4 py-3 text-xs leading-relaxed text-gray-600 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#B5B5B5]">
              Financial ranking compares monetary amounts only within the same
              benefit type (monthly, annual, one-time, insurance cover, or loan
              limit) and does not treat different benefit types as equivalent.
            </div>
          )}

          {rankingOutput.recommendations.map((scheme, index) => (
            <EligibleSchemeCard
              key={scheme.schemeId}
              scheme={scheme}
              rank={rankingOutput.hasPreferences ? index + 1 : null}
              showRecommendationReasons
              explanations={explanations}
              explainingId={explainingId}
              onExplainScheme={onExplainScheme}
            />
          ))}

          {rankingOutput.returnedCount < rankingOutput.totalEligible && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setViewMode("all")}
              >
                View All {rankingOutput.totalEligible} Eligible Schemes
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Complete Eligible Schemes View */}
      {viewMode === "all" && (
        <div className="grid grid-cols-1 gap-6">
          {eligibleSchemes.map((scheme) => (
            <EligibleSchemeCard
              key={scheme.schemeId}
              scheme={scheme}
              explanations={explanations}
              explainingId={explainingId}
              onExplainScheme={onExplainScheme}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export { SmartRecommendationsSection };
