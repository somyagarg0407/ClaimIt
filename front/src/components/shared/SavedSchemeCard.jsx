import { X, ArrowRight, ClipboardList, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Link } from "react-router-dom";

/**
 * A single saved scheme in the user's personal collection (My Schemes).
 * Uses the standardized benefit-only tray without processing durations or
 * fabricated match percentages.
 */
function SavedSchemeCard({
  slug,
  icon: Icon = FileText,
  title,
  category,
  level,
  description,
  benefit,
  savedLabel,
  trackedClaim,
  onTrack,
  onRemove,
}) {
  const displayCategory = Array.isArray(category) ? category[0] : category;
  const benefitText = benefit ? String(benefit).trim() : "See scheme details";

  return (
    <Card hover className="flex h-full flex-col gap-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
            <Icon className="h-5 w-5" strokeWidth={2} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 pt-0.5">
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
            <h3
              title={title}
              className="font-display line-clamp-2 text-base font-semibold leading-snug text-ink dark:text-white"
            >
              {title}
            </h3>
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
        <p className="line-clamp-2 text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
          {description}
        </p>
      )}

      <div className="mt-auto flex flex-col gap-4">
        <div className="flex min-h-[4.5rem] min-w-0 flex-col justify-center gap-1 rounded-xl border border-gray-100 bg-gray-50/70 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.04]">
          <span className="text-[11px] font-medium uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
            Benefit
          </span>
          <p
            title={benefitText}
            className="line-clamp-2 break-words text-sm font-semibold leading-snug text-ink dark:text-white"
          >
            {benefitText}
          </p>
        </div>

        <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">
              Saved {savedLabel}
            </span>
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
      </div>
    </Card>
  );
}

export { SavedSchemeCard };
