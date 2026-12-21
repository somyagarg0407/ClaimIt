import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowRight, Bookmark, Compass, SearchX } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SearchBar } from "@/components/shared/SearchBar";
import { CategoryChip } from "@/components/shared/CategoryChip";
import { SavedSchemeCard } from "@/components/shared/SavedSchemeCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { StartTrackingDialog } from "@/components/claims/StartTrackingDialog";
import { CATEGORIES } from "@/lib/schemes";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";

const PAGE_SIZE = 6;

function relativeSavedLabel(isoDate) {
  const diffDays = Math.floor((Date.now() - new Date(isoDate).getTime()) / 86400000);
  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  const weeks = Math.floor(diffDays / 7);
  if (weeks < 5) return `${weeks} week${weeks > 1 ? "s" : ""} ago`;
  const months = Math.floor(diffDays / 30);
  return `${months} month${months > 1 ? "s" : ""} ago`;
}

function MySchemes() {
  usePageTitle("My Schemes");
  const navigate = useNavigate();
  const { token } = useAuth();
  const { refreshNotifications } = useNotifications();
  const toast = useToast();

  const [status, setStatus] = useState("loading");
  const [savedRecords, setSavedRecords] = useState([]);
  const [claimsByScheme, setClaimsByScheme] = useState({});
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All Saved");
  const [page, setPage] = useState(1);

  const [trackingTarget, setTrackingTarget] = useState(null);
  const [startingTrack, setStartingTrack] = useState(false);

  const fetchSavedSchemes = useCallback(async () => {
    if (!token) { setStatus("ready"); return; }
    setStatus("loading");
    try {
      const [savedRes, claimsRes] = await Promise.all([
        apiRequest("/saved-schemes", {
          headers: { Authorization: `Bearer ${token}` },
        }),
        apiRequest("/claims", {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => ({ claims: [] })),
      ]);

      const records = (savedRes.data || [])
        .filter((item) => item.scheme)
        .map((item) => ({
          id: item._id,
          slug: item.scheme._id,
          title: item.scheme.name,
          category: item.scheme.category,
          benefit: item.scheme.estimatedBenefit,
          savedLabel: relativeSavedLabel(item.createdAt),
          savedAt: item.createdAt,
        }));

      const claimMap = {};
      for (const c of claimsRes.claims || []) {
        const sId = c.scheme?._id || c.scheme;
        if (sId) claimMap[sId] = c;
      }

      setSavedRecords(records);
      setClaimsByScheme(claimMap);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [token]);

  useEffect(() => { fetchSavedSchemes(); }, [fetchSavedSchemes]);

  const availableCategories = useMemo(() => {
    const unique = [
      ...new Set(
        savedRecords
          .flatMap((r) => (Array.isArray(r.category) ? r.category : [r.category]))
          .filter(Boolean)
      ),
    ];
    return ["All Saved", ...unique];
  }, [savedRecords]);

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    return savedRecords.filter((r) => {
      const primary = Array.isArray(r.category) ? r.category[0] : r.category;
      const matchCat = activeCategory === "All Saved" || primary === activeCategory;
      const matchSearch = !query || r.title.toLowerCase().includes(query);
      return matchCat && matchSearch;
    });
  }, [savedRecords, search, activeCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleRecords = filteredRecords.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function handleSearchChange(value) { setSearch(value); setPage(1); }
  function handleCategoryChange(label) { setActiveCategory(label); setPage(1); }

  async function handleUndoRemove(record) {
    if (!record || !token) return;
    try {
      await apiRequest("/saved-schemes", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schemeId: record.slug }),
      });
      await fetchSavedSchemes();
      toast.success("Restored to My Schemes", record.title);
    } catch (err) {
      if (err.status === 409) {
        await fetchSavedSchemes();
      } else {
        toast.error("Could not restore scheme", err.message || "Please try again.");
      }
    }
  }

  async function handleRemove(schemeId) {
    const removedRecord = savedRecords.find((r) => r.slug === schemeId);
    setSavedRecords((prev) => prev.filter((r) => r.slug !== schemeId));
    try {
      await apiRequest(`/saved-schemes/${schemeId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.info(
        "Removed from My Schemes",
        removedRecord?.title,
        removedRecord
          ? {
              duration: 6000,
              action: {
                label: "Undo",
                onClick: () => handleUndoRemove(removedRecord),
              },
            }
          : undefined
      );
    } catch {
      fetchSavedSchemes();
    }
  }

  async function handleConfirmTrack() {
    if (!trackingTarget || !token) return;
    setStartingTrack(true);
    try {
      const data = await apiRequest("/claims", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schemeId: trackingTarget.slug }),
      });
      setClaimsByScheme((prev) => ({
        ...prev,
        [trackingTarget.slug]: data.claim,
      }));
      setTrackingTarget(null);
      refreshNotifications();
      toast.success(
        "Added to My Claims",
        `${trackingTarget.title} is now tracked as Planning to Apply.`
      );
    } catch (err) {
      if (err.status === 409 && err.data?.claimId) {
        setClaimsByScheme((prev) => ({
          ...prev,
          [trackingTarget.slug]: { _id: err.data.claimId, status: "Planning to Apply" },
        }));
        setTrackingTarget(null);
        toast.info("Already tracked in My Claims");
      } else {
        toast.error("Could not start tracking", err.message || "Please try again.");
      }
    } finally {
      setStartingTrack(false);
    }
  }

  const hasAnySaved = savedRecords.length > 0;

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <Bookmark className="h-3.5 w-3.5" />
            Your Saved Collection
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">My Schemes</h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            The opportunities you&apos;ve saved — review, compare, and apply whenever you&apos;re ready.
          </p>
          {status === "ready" && hasAnySaved && (
            <p className="text-sm text-gray-400 dark:text-[#8A8A8A]">
              <span className="tabular-mono font-semibold text-ink dark:text-white">{savedRecords.length}</span>{" "}
              scheme{savedRecords.length === 1 ? "" : "s"} saved
            </p>
          )}
        </div>

        {status === "loading" && <SavedSchemesSkeleton />}

        {status === "error" && (
          <EmptyState icon={AlertTriangle} title="We couldn't load your saved schemes"
            description="Something went wrong. Please check your connection and try again."
            actionLabel="Retry" onAction={fetchSavedSchemes} />
        )}

        {status === "ready" && !hasAnySaved && (
          <EmptyState icon={Bookmark} title="You haven't saved any schemes yet"
            description="Explore personalized recommendations and build your own collection of schemes worth applying to."
            actionLabel="Explore Schemes" onAction={() => navigate("/discover")} />
        )}

        {status === "ready" && hasAnySaved && (
          <>
            <div className="flex flex-col gap-6">
              <SearchBar value={search} onChange={handleSearchChange} placeholder="Search your saved schemes..." />
              <div className="no-scrollbar -mx-6 flex gap-2.5 overflow-x-auto px-6 sm:mx-0 sm:flex-wrap sm:px-0">
                {availableCategories.map((label) => {
                  const categoryMeta = CATEGORIES.find((c) => c.label === label);
                  return (
                    <CategoryChip key={label} label={label} icon={categoryMeta?.icon}
                      active={activeCategory === label} onClick={() => handleCategoryChange(label)} />
                  );
                })}
              </div>
            </div>

            {visibleRecords.length > 0 ? (
              <div className="flex flex-col gap-8">
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <AnimatePresence initial={false}>
                    {visibleRecords.map((record) => (
                      <motion.div key={record.slug} layout
                        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}>
                        <SavedSchemeCard
                          {...record}
                          trackedClaim={claimsByScheme[record.slug]}
                          onTrack={() => setTrackingTarget(record)}
                          onRemove={() => handleRemove(record.slug)}
                        />
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
                <Pagination page={currentPage} totalPages={totalPages} onChange={setPage} />
              </div>
            ) : (
              <EmptyState icon={SearchX} title="No saved schemes match your search"
                description="Try a different keyword or clear the category filter to see the rest of your collection."
                actionLabel="Clear filters" onAction={() => { setSearch(""); setActiveCategory("All Saved"); setPage(1); }} />
            )}

            <Card className="flex flex-col items-center gap-4 p-8 text-center sm:flex-row sm:justify-between sm:text-left">
              <div className="flex flex-col gap-1">
                <span className="flex items-center justify-center gap-2 text-sm font-semibold text-ink sm:justify-start">
                  <Compass className="h-4 w-4 text-brand-600 dark:text-brand-400" strokeWidth={2} />
                  Keep exploring
                </span>
                <p className="text-sm text-gray-500 dark:text-[#B5B5B5]">
                  More schemes are waiting to be discovered — new matches show up as your profile improves.
                </p>
              </div>
              <Button as={Link} to="/discover" variant="secondary" className="w-full shrink-0 sm:w-auto">
                Explore Schemes <ArrowRight className="h-4 w-4" />
              </Button>
            </Card>
          </>
        )}
      </Container>

      <StartTrackingDialog
        open={Boolean(trackingTarget)}
        schemeName={trackingTarget?.title}
        loading={startingTrack}
        onClose={() => setTrackingTarget(null)}
        onConfirm={handleConfirmTrack}
      />
    </Section>
  );
}

function SavedSchemesSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 shrink-0 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
              <div className="flex flex-col gap-2 pt-0.5">
                <div className="h-4 w-24 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
                <div className="h-4 w-40 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
              </div>
            </div>
            <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          </div>
          <div className="flex flex-col gap-2">
            <div className="h-3 w-full animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
            <div className="h-3 w-2/3 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          </div>
          <div className="h-16 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-9 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
        </Card>
      ))}
    </div>
  );
}

export default MySchemes;
