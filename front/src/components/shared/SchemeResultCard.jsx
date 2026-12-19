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
    <Card className="group liquid-glass-card liquid-glass-card-hover flex h-full flex-col gap-4 rounded-2xl border-0 bg-transparent p-6 shadow-none dark:border-0 dark:bg-transparent dark:shadow-none">
      {/* Header: Icon, Category, Title, Bookmark */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-600/12 bg-brand-50/85 text-brand-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] transition-colors duration-200 group-hover:border-brand-600/25 group-hover:bg-brand-50 dark:border-brand-400/20 dark:bg-brand-600/15 dark:text-brand-300 dark:shadow-none">
            <Icon className="h-5 w-5" strokeWidth={2} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 pt-0.5">
            {displayCategory && (
              <Badge
                variant="outline"
                size="sm"
                className="w-fit max-w-full truncate border-brand-800/10 bg-white/75 text-gray-700 backdrop-blur-sm dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#D4D4D4]"
              >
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
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all duration-200 backdrop-blur-sm",
            bookmarked
              ? "border-brand-600/25 bg-brand-50/90 text-brand-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-brand-400/30 dark:bg-brand-600/20 dark:text-brand-300 dark:shadow-none"
              : "border-brand-800/10 bg-white/70 text-gray-400 hover:border-brand-600/25 hover:bg-brand-25 hover:text-brand-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/35 dark:hover:border-brand-400/35 dark:hover:bg-brand-600/10 dark:hover:text-brand-300"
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
        <div className="flex min-h-[4.75rem] min-w-0 flex-col justify-center gap-1 rounded-xl border border-brand-800/[0.07] bg-ivory-muted/75 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-sm dark:border-white/[0.07] dark:bg-white/[0.035] dark:shadow-none">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-brand-700/75 dark:text-brand-300/80">
            Benefit
          </span>
          <p
            title={benefitText}
            className="line-clamp-2 break-words text-sm font-semibold leading-snug text-ink dark:text-white"
          >
            {benefitText}
          </p>
        </div>

        <Button
          as={Link}
          to={detailPath}
          variant="secondary"
          className="w-full border-brand-800/12 bg-white/80 backdrop-blur-sm transition-all duration-200 group-hover:border-brand-600/35 group-hover:bg-brand-25/90 dark:border-white/[0.1] dark:bg-white/[0.05] dark:group-hover:border-brand-400/35 dark:group-hover:bg-brand-600/15"
        >
          View Details
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Button>
      </div>
    </Card>
  );
}

export { SchemeResultCard };
