import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bookmark, ArrowRight, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

/**
 * Standardized scheme card used on Discover, search results, and Related Schemes.
 * Prioritizes the estimated benefit in a clean, clamped single-focus benefit
 * block without processing duration or secondary clutter.
 */
function SchemeResultCard({
  schemeId,
  slug,
  icon: Icon = FileText,
  title,
  category,
  description,
  benefit,
  initialSaved = false,
}) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [bookmarked, setBookmarked] = useState(initialSaved);
  const [saving, setSaving] = useState(false);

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
      if (err.status === 409) {
        setBookmarked(true);
      }
    } finally {
      setSaving(false);
    }
  }

  const displayCategory = Array.isArray(category) ? category[0] : category;
  const benefitText = benefit ? String(benefit).trim() : "See scheme details";

  return (
    <Card hover className="flex h-full flex-col gap-4 p-6">
      {/* Header: Icon, Category, Title, Bookmark */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
            <Icon className="h-5 w-5" strokeWidth={2} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 pt-0.5">
            {displayCategory && (
              <Badge variant="outline" size="sm" className="w-fit max-w-full truncate">
                {displayCategory}
              </Badge>
            )}
            <h3
              title={title}
              className="font-display line-clamp-2 min-h-[2.75rem] text-base font-semibold leading-snug text-ink dark:text-white"
            >
              {title}
            </h3>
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

      {/* Short description */}
      <p className="line-clamp-2 min-h-[2.75rem] text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
        {description || "Verified government scheme with official eligibility and application guidance."}
      </p>

      {/* Benefit block + CTA anchored to bottom */}
      <div className="mt-auto flex flex-col gap-4 pt-1">
        <div className="flex min-h-[4.75rem] min-w-0 flex-col justify-center gap-1 rounded-xl border border-gray-100 bg-gray-50/70 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.04]">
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

        <Button as={Link} to={detailPath} variant="secondary" className="w-full">
          View Details
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </Card>
  );
}

export { SchemeResultCard };
