import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bookmark, ArrowRight, Clock, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

/**
 * The Discover results card. This is intentionally a separate component
 * from shared/SchemeCard (the lighter teaser card used in the landing
 * page's "Popular Schemes" grid) — Discover needs more data per card
 * (processing time, document count, bookmarking) and overloading the
 * landing-page card with those props would compromise its simplicity there.
 * Both share the same visual language (Card primitive, brand-50 icon tile,
 * tabular-mono numerics, hover lift).
 */
function SchemeResultCard({
  schemeId,   // MongoDB _id for API calls
  slug,       // kept for backwards-compat / static data paths
  icon: Icon = FileText,
  title,
  category,
  description,
  benefit,
  matchPercent,       // optional — not returned by backend listing
  processingTime,
  documentsCount,     // optional — not returned by backend listing
  initialSaved = false,
}) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [bookmarked, setBookmarked] = useState(initialSaved);
  const [saving, setSaving] = useState(false);

  // Prefer the MongoDB _id for both the detail link and the API.
  const id = schemeId || slug;
  const detailPath = `/schemes/${id}`;

  async function handleBookmark() {
    if (!token) {
      navigate("/login");
      return;
    }

    setSaving(true);
    try {
      if (bookmarked) {
        await apiRequest(`/saved-schemes/${id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        setBookmarked(false);
      } else {
        await apiRequest("/saved-schemes", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ schemeId: id }),
        });
        setBookmarked(true);
      }
    } catch (err) {
      // 409 = already saved — treat as already-saved rather than erroring.
      if (err.status === 409) {
        setBookmarked(true);
      }
      // Other errors: silently restore previous state (no toast system yet).
    } finally {
      setSaving(false);
    }
  }

  const displayCategory = Array.isArray(category) ? category[0] : category;

  return (
    <Card hover className="flex flex-col gap-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
            <Icon className="h-5 w-5" strokeWidth={2} />
          </div>
          <div className="flex flex-col gap-1.5 pt-0.5">
            <Badge variant="outline" size="sm" className="w-fit">
              {displayCategory}
            </Badge>
            <h3 className="font-display text-base font-semibold leading-snug text-ink dark:text-white">{title}</h3>
          </div>
        </div>

        <button
          type="button"
          onClick={handleBookmark}
          disabled={saving}
          aria-label={bookmarked ? "Remove bookmark" : "Bookmark this scheme"}
          aria-pressed={bookmarked}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-200",
            bookmarked
              ? "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-600/30 dark:bg-brand-600/10 dark:text-brand-400"
              : "border-gray-100 text-gray-300 hover:border-brand-200 hover:text-brand-600 dark:border-white/[0.06] dark:text-white/20 dark:hover:border-brand-500/30 dark:hover:text-brand-400"
          )}
        >
          <Bookmark className="h-4 w-4" strokeWidth={2} fill={bookmarked ? "currentColor" : "none"} />
        </button>
      </div>

      {description && (
        <p className="line-clamp-2 text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">{description}</p>
      )}

      <div className="grid grid-cols-2 gap-3 rounded-xl bg-gray-50/70 p-3.5 sm:grid-cols-4 dark:bg-white/[0.04]">
        {matchPercent !== undefined && (
          <Stat label="Match" value={`\${matchPercent}%`} highlight mono />
        )}
        <Stat label="Benefit" value={benefit} />
        {processingTime && <Stat label="Processing" mono value={processingTime} icon={Clock} />}
        {documentsCount !== undefined && (
          <Stat label="Documents" mono value={`${documentsCount} docs`} icon={FileText} />
        )}
      </div>

      <Button as={Link} to={detailPath} variant="secondary" className="w-full">
        View Details
        <ArrowRight className="h-4 w-4" />
      </Button>
    </Card>
  );
}

function Stat({ label, value, icon: Icon, highlight = false, mono = false }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <span title={typeof value === "string" ? value : undefined} className={cn("text-sm font-semibold line-clamp-2", mono && "tabular-mono", highlight ? "text-brand-700 dark:text-brand-400" : "text-ink dark:text-white")}>
        {value}
      </span>
      <span className="flex items-center gap-1 text-[11px] font-medium text-gray-400 dark:text-[#8A8A8A]">
        {Icon && <Icon className="h-3 w-3" strokeWidth={2} />}
        {label}
      </span>
    </div>
  );
}

export { SchemeResultCard };

