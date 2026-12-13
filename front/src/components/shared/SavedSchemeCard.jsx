import { Sparkles, X, ArrowRight, ClipboardList, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/**
 * A single saved scheme in the user's personal collection. Distinct from
 * shared/SchemeCard (landing page teaser) and shared/SchemeResultCard
 * (Discover results) — this one needs a remove action, a saved date, and a
 * short "why we recommended it" note that don't belong on either of those.
 * Shares the same visual language (Card primitive, brand-50 icon tile,
 * tabular-mono numerics, soft stat tray) so it still reads as one product.
 */
function matchTier(matchPercent) {
  if (matchPercent >= 85) return "Strong Match";
  if (matchPercent >= 65) return "Good Match";
  return "Limited Match";
}

function SavedSchemeCard({
  slug,
  icon: Icon = FileText,
  title,
  category,
  level,
  description,
  benefit,
  matchPercent,
  savedLabel,
  whyRecommended,
  trackedClaim,
  onTrack,
  onRemove,
}) {
  const displayCategory = Array.isArray(category) ? category[0] : category;

  return (
    <Card hover className="flex flex-col gap-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
            <Icon className="h-5 w-5" strokeWidth={2} />
          </div>
          <div className="flex flex-col gap-1.5 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {displayCategory && (
                <Badge variant="outline" size="sm">
                  {displayCategory}
                </Badge>
              )}
              {level && (
                <Badge variant="outline" size="sm">
                  {level}
                </Badge>
              )}
            </div>
            <h3 className="font-display text-base font-semibold leading-snug text-ink dark:text-white">{title}</h3>
          </div>
        </div>

        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove from saved schemes"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-100 text-gray-300 transition-colors duration-200 hover:border-gray-200 hover:text-ink dark:border-white/[0.06] dark:text-white/20 dark:hover:border-white/[0.12] dark:hover:text-white"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>

      {description && (
        <p className="line-clamp-2 text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">{description}</p>
      )}

      {whyRecommended && (
        <div className="flex items-start gap-2 rounded-xl bg-brand-25/60 p-3 dark:bg-brand-600/10">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" strokeWidth={2} />
          <p className="text-xs leading-relaxed text-brand-800 dark:text-brand-400">{whyRecommended}</p>
        </div>
      )}

      <div className={`grid gap-3 rounded-xl bg-gray-50/70 p-3.5 dark:bg-white/[0.04] ${matchPercent !== undefined ? "grid-cols-3" : "grid-cols-1"}`}>
        {matchPercent !== undefined && (
          <Stat label="AI Match" value={`\${matchPercent}%`} highlight mono />
        )}
        <Stat label="Benefit" value={benefit} />
        {matchPercent !== undefined && (
          <Stat label="Status" value={matchTier(matchPercent)} />
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">Saved {savedLabel}</span>
          {trackedClaim && (
            <Badge variant="soft" size="sm">
              Tracked · {trackedClaim.status}
            </Badge>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {trackedClaim ? (
            <Button as={Link} to={`/my-claims/${trackedClaim._id}`} size="sm" className="flex-1">
              <ClipboardList className="h-3.5 w-3.5" />
              View Tracker
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={onTrack} className="flex-1">
              <ClipboardList className="h-3.5 w-3.5" />
              Start Tracking
            </Button>
          )}
          <Button as={Link} to={`/schemes/${slug}`} variant="secondary" size="sm" className="flex-1">
            View Details
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Stat({ label, value, highlight = false, mono = false }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <span
        className={cn(
          "text-[0.8125rem] font-semibold leading-tight line-clamp-2", mono && "tabular-mono",
          highlight ? "text-brand-700 dark:text-brand-400" : "text-ink dark:text-white"
        )}
      >
        {value}
      </span>
      <span className="text-[11px] font-medium text-gray-400 dark:text-[#8A8A8A]">{label}</span>
    </div>
  );
}

export { SavedSchemeCard };
