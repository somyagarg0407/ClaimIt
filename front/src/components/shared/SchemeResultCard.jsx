import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bookmark, ArrowRight, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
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
  onBookmarkChange,
}) {
  const { token } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [bookmarked, setBookmarked] = useState(initialSaved);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBookmarked(Boolean(initialSaved));
  }, [initialSaved]);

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
        onBookmarkChange?.(id, false);
        toast.info("Removed from My Schemes", title, {
          duration: 6000,
          action: {
            label: "Undo",
            onClick: async () => {
              try {
                await apiRequest("/saved-schemes", {
                  method: "POST",
                  headers: { Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ schemeId: id }),
                });
                setBookmarked(true);
                onBookmarkChange?.(id, true);
                toast.success("Saved back to My Schemes", title);
              } catch (undoErr) {
                if (undoErr.status === 409) {
                  setBookmarked(true);
                  onBookmarkChange?.(id, true);
                } else {
                  toast.error("Could not restore bookmark", undoErr.message);
                }
              }
            },
          },
        });
      } else {
        await apiRequest("/saved-schemes", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ schemeId: id }),
        });
        setBookmarked(true);
        onBookmarkChange?.(id, true);
        toast.success("Saved to My Schemes", title);
      }
    } catch (err) {
      if (err.status === 409) {
        setBookmarked(true);
        onBookmarkChange?.(id, true);
        toast.info("Already in My Schemes", title);
      } else {
        toast.error("Could not update bookmark", err.message || "Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  const displayCategory = Array.isArray(category) ? category[0] : category;
  const benefitText = benefit ? String(benefit).trim() : "See scheme details";

  return (
    <Card className="group flex h-full flex-col gap-4 rounded-2xl border border-[#DBD2C6] bg-white p-5 sm:p-6 shadow-[0_2px_6px_rgba(23,100,95,0.06),0_10px_24px_-12px_rgba(23,100,95,0.16)] transition-[transform,border-color,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:border-brand-600/45 hover:shadow-[0_4px_12px_rgba(23,100,95,0.10),0_18px_36px_-14px_rgba(23,100,95,0.24)] focus-within:border-brand-600/50 focus-within:ring-2 focus-within:ring-brand-600/15 dark:border-white/[0.14] dark:bg-[#111418] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_12px_28px_-12px_rgba(0,0,0,0.85)] dark:hover:border-brand-400/45 dark:hover:bg-[#161B21] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_18px_38px_-14px_rgba(0,0,0,0.92),0_0_0_1px_rgba(58,166,157,0.18)] dark:focus-within:border-brand-400/50 dark:focus-within:ring-2 dark:focus-within:ring-brand-400/20">
      {/* Header: Icon, Category, Title, Bookmark */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-600/15 bg-brand-50 text-brand-700 transition-colors duration-200 group-hover:border-brand-600/30 group-hover:bg-brand-100/70 dark:border-brand-400/20 dark:bg-brand-600/15 dark:text-brand-300 dark:group-hover:border-brand-400/45 dark:group-hover:bg-brand-600/30 dark:group-hover:text-brand-200">
            <Icon className="h-5 w-5" strokeWidth={2} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 pt-0.5">
            {displayCategory && (
              <Badge
                variant="outline"
                size="sm"
                className="w-fit max-w-full truncate border-brand-700/15 bg-brand-25 text-brand-800 dark:border-brand-400/25 dark:bg-brand-600/15 dark:text-brand-300"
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
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all duration-200",
            bookmarked
              ? "border-brand-600/30 bg-brand-50 text-brand-700 dark:border-brand-400/35 dark:bg-brand-600/25 dark:text-brand-300"
              : "border-[#DDD5CA] bg-[#FAF7F3] text-gray-500 hover:border-brand-600/30 hover:bg-brand-25 hover:text-brand-700 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white/50 dark:hover:border-brand-400/35 dark:hover:bg-brand-600/15 dark:hover:text-brand-300"
          )}
        >
          <Bookmark className="h-4 w-4" strokeWidth={2} fill={bookmarked ? "currentColor" : "none"} />
        </button>
      </div>

      {/* Short description */}
      <p className="line-clamp-2 min-h-[2.75rem] text-sm leading-relaxed text-gray-600 dark:text-[#C2C2C2]">
        {description || "Verified government scheme with official eligibility and application guidance."}
      </p>

      {/* Benefit block + CTA anchored to bottom */}
      <div className="mt-auto flex flex-col gap-4 pt-1">
        <div className="flex min-h-[4.75rem] min-w-0 flex-col justify-center gap-1 rounded-xl border border-[#E5DDD2] bg-[#F8F5F0] px-4 py-3 dark:border-white/[0.10] dark:bg-white/[0.04]">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-brand-700 dark:text-brand-300">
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
          className="w-full border-brand-800/15 bg-[#F8F5F0] text-ink transition-all duration-200 group-hover:border-brand-600/40 group-hover:bg-brand-50/80 group-hover:text-brand-900 dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-white dark:group-hover:border-brand-400/45 dark:group-hover:bg-brand-600/25 dark:group-hover:text-white dark:hover:border-brand-400/60 dark:hover:bg-brand-600/35 dark:hover:text-white dark:active:bg-brand-600/45 dark:focus-visible:outline-none dark:focus-visible:ring-2 dark:focus-visible:ring-brand-400"
        >
          View Details
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 dark:text-white/90 dark:group-hover:text-white" />
        </Button>
      </div>
    </Card>
  );
}

export { SchemeResultCard };
