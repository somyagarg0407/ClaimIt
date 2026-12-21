import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  ClipboardList,
  Compass,
  SearchX,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CountUp } from "@/components/ui/CountUp";
import { SearchBar } from "@/components/shared/SearchBar";
import { CategoryChip } from "@/components/shared/CategoryChip";
import { ClaimCard } from "@/components/shared/ClaimCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { StatusUpdateDialog } from "@/components/claims/StatusUpdateDialog";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import {
  CLAIM_STATUSES,
  STATUS_META,
  normalizeClaimStatus,
} from "@/lib/claims";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 6;

function SummaryStatCard({ label, value, highlight = false, active = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-all duration-200",
        active
          ? "border-brand-600 bg-brand-25/70 dark:border-brand-500 dark:bg-brand-600/15"
          : "border-gray-100 bg-white hover:border-brand-200 dark:border-white/[0.06] dark:bg-[#0A0A0A] dark:hover:border-brand-500/30"
      )}
    >
      <span
        className={cn(
          "tabular-mono text-2xl font-bold",
          highlight
            ? "text-brand-700 dark:text-brand-400"
            : "text-ink dark:text-white"
        )}
      >
        <CountUp to={value} />
      </span>
      <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
        {label}
      </span>
    </button>
  );
}

function MyClaims() {
  usePageTitle("My Claims");
  const navigate = useNavigate();
  const { token } = useAuth();
  const { refreshNotifications } = useNotifications();
  const toast = useToast();

  const [fetchState, setFetchState] = useState("loading");
  const [claims, setClaims] = useState([]);
  const [search, setSearch] = useState("");
  const [activeStatus, setActiveStatus] = useState("All");
  const [page, setPage] = useState(1);

  const [editingClaim, setEditingClaim] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const fetchClaims = useCallback(async () => {
    if (!token) {
      setFetchState("ready");
      return;
    }

    setFetchState("loading");
    try {
      const data = await apiRequest("/claims", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setClaims(data.claims || []);
      setFetchState("ready");
    } catch {
      setFetchState("error");
    }
  }, [token]);

  useEffect(() => {
    fetchClaims();
  }, [fetchClaims]);

  const summary = useMemo(() => {
    let planningOrPreparing = 0;
    let submittedOrUnderReview = 0;
    let approved = 0;
    let needsAttention = 0;

    for (const c of claims) {
      const s = normalizeClaimStatus(c.status);
      if (s === "Planning to Apply" || s === "Preparing Documents") {
        planningOrPreparing += 1;
      } else if (s === "Application Submitted" || s === "Under Review") {
        submittedOrUnderReview += 1;
      } else if (s === "Approved") {
        approved += 1;
      } else if (
        s === "Ready to Submit" ||
        s === "On Hold" ||
        s === "Rejected"
      ) {
        needsAttention += 1;
      }
    }

    return {
      total: claims.length,
      planningOrPreparing,
      submittedOrUnderReview,
      approved,
      needsAttention,
    };
  }, [claims]);

  const statusCounts = useMemo(() => {
    const counts = { All: claims.length };
    for (const status of CLAIM_STATUSES) counts[status] = 0;
    for (const c of claims) {
      const s = normalizeClaimStatus(c.status);
      counts[s] = (counts[s] || 0) + 1;
    }
    return counts;
  }, [claims]);

  const filteredClaims = useMemo(() => {
    const query = search.trim().toLowerCase();
    return claims.filter((c) => {
      const s = normalizeClaimStatus(c.status);
      const matchesStatus = activeStatus === "All" || s === activeStatus;
      if (!matchesStatus) return false;
      if (!query) return true;

      const name = (c.scheme?.name || "").toLowerCase();
      const dept = (c.scheme?.department || "").toLowerCase();
      const appId = (c.applicationId || "").toLowerCase();
      return (
        name.includes(query) || dept.includes(query) || appId.includes(query)
      );
    });
  }, [claims, activeStatus, search]);

  const totalPages = Math.max(1, Math.ceil(filteredClaims.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleClaims = filteredClaims.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  function handleSearchChange(value) {
    setSearch(value);
    setPage(1);
  }

  function handleStatusFilterChange(status) {
    setActiveStatus(status);
    setPage(1);
  }

  async function handleUpdateStatus(payload) {
    if (!editingClaim) return;
    setUpdatingStatus(true);
    try {
      const data = await apiRequest(`/claims/${editingClaim._id}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      const updated = data.claim;
      setClaims((prev) =>
        prev.map((item) => (item._id === updated._id ? updated : item))
      );
      setEditingClaim(null);
      refreshNotifications();
      toast.success(
        "Status updated",
        `${updated.scheme?.name || "Application"} is now ${updated.status}.`
      );
    } catch (err) {
      toast.error(
        "Could not update status",
        err.message || "Please try again."
      );
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        {/* Header */}
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <ClipboardList className="h-3.5 w-3.5" />
            Application Tracker
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            My Claims
          </h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            Track your government scheme applications, manage documents and stay updated at every step.
          </p>
        </div>

        {fetchState === "loading" && <ClaimsSkeleton />}

        {fetchState === "error" && (
          <EmptyState
            icon={AlertTriangle}
            title="We couldn't load your claims"
            description="Something went wrong on our end. Please check your connection and try again."
            actionLabel="Retry"
            onAction={fetchClaims}
          />
        )}

        {fetchState === "ready" && claims.length === 0 && (
          <div className="flex flex-col items-center gap-5 rounded-2xl border border-dashed border-gray-200 px-6 py-16 text-center dark:border-white/[0.08]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
              <ClipboardList className="h-6 w-6" strokeWidth={2} />
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="font-display text-xl font-semibold text-ink dark:text-white">
                Your application journey starts here.
              </h2>
              <p className="max-w-md text-[0.9375rem] leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                Found a government scheme that suits you? Start tracking it here to manage documents, monitor progress and stay organized.
              </p>
              <p className="mt-1 text-xs text-gray-400 dark:text-[#8A8A8A]">
                Note: Schemes saved in{" "}
                <Link
                  to="/my-schemes"
                  className="font-medium text-brand-700 underline-offset-4 hover:underline dark:text-brand-400"
                >
                  My Schemes
                </Link>{" "}
                are bookmarks only — an application appears here once you explicitly start tracking it.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button onClick={() => navigate("/discover")}>
                Explore Schemes
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                as={Link}
                to="/my-schemes"
                variant="secondary"
              >
                <Bookmark className="h-4 w-4" />
                View My Schemes
              </Button>
            </div>
          </div>
        )}

        {fetchState === "ready" && claims.length > 0 && (
          <>
            {/* Summary Statistics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <SummaryStatCard
                label="Total Tracked Applications"
                value={summary.total}
                active={activeStatus === "All"}
                onClick={() => handleStatusFilterChange("All")}
              />
              <SummaryStatCard
                label="Planning / Preparing"
                value={summary.planningOrPreparing}
                active={
                  activeStatus === "Planning to Apply" ||
                  activeStatus === "Preparing Documents"
                }
                onClick={() => handleStatusFilterChange("Planning to Apply")}
              />
              <SummaryStatCard
                label="Submitted / Under Review"
                value={summary.submittedOrUnderReview}
                active={
                  activeStatus === "Application Submitted" ||
                  activeStatus === "Under Review"
                }
                onClick={() => handleStatusFilterChange("Application Submitted")}
              />
              <SummaryStatCard
                label="Approved"
                value={summary.approved}
                highlight={summary.approved > 0}
                active={activeStatus === "Approved"}
                onClick={() => handleStatusFilterChange("Approved")}
              />
              <SummaryStatCard
                label="Needs Attention"
                value={summary.needsAttention}
                highlight={summary.needsAttention > 0}
                active={
                  activeStatus === "Ready to Submit" ||
                  activeStatus === "On Hold" ||
                  activeStatus === "Rejected"
                }
                onClick={() => handleStatusFilterChange("Ready to Submit")}
              />
            </div>

            {/* Search & Status Filters */}
            <div className="flex flex-col gap-4">
              <SearchBar
                value={search}
                onChange={handleSearchChange}
                placeholder="Search tracked applications by scheme, department, or ID..."
              />

              <div className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6 sm:mx-0 sm:flex-wrap sm:px-0">
                <CategoryChip
                  label={`All (${statusCounts.All})`}
                  active={activeStatus === "All"}
                  onClick={() => handleStatusFilterChange("All")}
                />
                {CLAIM_STATUSES.map((status) => {
                  const meta = STATUS_META[status];
                  const count = statusCounts[status] || 0;
                  return (
                    <CategoryChip
                      key={status}
                      label={`${status}${count > 0 ? ` (${count})` : ""}`}
                      icon={meta?.icon}
                      active={activeStatus === status}
                      onClick={() => handleStatusFilterChange(status)}
                    />
                  );
                })}
              </div>
            </div>

            {/* Application Cards Grid */}
            {visibleClaims.length > 0 ? (
              <div className="flex flex-col gap-8">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {visibleClaims.map((claim) => (
                    <ClaimCard
                      key={claim._id}
                      claim={claim}
                      onUpdateStatus={(c) => setEditingClaim(c)}
                    />
                  ))}
                </div>
                <Pagination
                  page={currentPage}
                  totalPages={totalPages}
                  onChange={setPage}
                />
              </div>
            ) : (
              <EmptyState
                icon={SearchX}
                title="No applications match this filter"
                description="Try another status filter or clear your search query to see all tracked applications."
                actionLabel="Clear filters"
                onAction={() => {
                  setSearch("");
                  setActiveStatus("All");
                  setPage(1);
                }}
              />
            )}

            {/* Explore / My Schemes Footer Card */}
            <Card className="flex flex-col items-center gap-4 p-8 text-center sm:flex-row sm:justify-between sm:text-left">
              <div className="flex flex-col gap-1">
                <span className="flex items-center justify-center gap-2 text-sm font-semibold text-ink sm:justify-start dark:text-white">
                  <Compass
                    className="h-4 w-4 text-brand-600 dark:text-brand-400"
                    strokeWidth={2}
                  />
                  Ready to track another scheme?
                </span>
                <p className="text-sm text-gray-500 dark:text-[#B5B5B5]">
                  Discover new schemes or pick one from My Schemes to start tracking its application steps.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
                <Button
                  as={Link}
                  to="/my-schemes"
                  variant="outline"
                  className="w-full shrink-0 sm:w-auto"
                >
                  My Schemes
                </Button>
                <Button
                  as={Link}
                  to="/discover"
                  variant="secondary"
                  className="w-full shrink-0 sm:w-auto"
                >
                  Explore Schemes
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          </>
        )}
      </Container>

      <StatusUpdateDialog
        open={Boolean(editingClaim)}
        claim={editingClaim}
        loading={updatingStatus}
        onClose={() => setEditingClaim(null)}
        onConfirm={handleUpdateStatus}
      />
    </Section>
  );
}

function ClaimsSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-2xl border border-gray-100 bg-white p-4 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
          >
            <div className="h-7 w-10 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" />
            <div className="h-3 w-24 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="flex flex-col gap-5 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5">
                <div className="h-11 w-11 shrink-0 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
                <div className="flex flex-col gap-2 pt-0.5">
                  <div className="h-4 w-40 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
                  <div className="h-3 w-32 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
                </div>
              </div>
              <div className="h-6 w-24 shrink-0 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
            </div>
            <div className="h-16 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
            <div className="h-8 w-full animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
            <div className="h-10 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
            <div className="h-9 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
          </Card>
        ))}
      </div>
    </div>
  );
}

export default MyClaims;
