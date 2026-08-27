import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, ClipboardList, Compass } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ClaimCard } from "@/components/shared/ClaimCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

const PAGE_SIZE = 6;

/*
  Backend claim statuses: Submitted, Under Review, Action Required, Approved, Rejected, Disbursed
  ClaimCard STATUS_META covers: Draft, Submitted, Documents Required, Under Review, Approved, Rejected, Completed
  Map backend-only statuses to the closest ClaimCard status for display.
*/
const STATUS_NEXT_ACTION = {
  Submitted: "Your application has been submitted — we'll notify you once review begins.",
  "Under Review": "Sit tight — the department is verifying your submitted details.",
  "Action Required": "Action needed — check the scheme portal for next steps.",
  Approved: "Your application was approved — benefit processing is underway.",
  Rejected: "Your application was rejected. You may reapply if your circumstances change.",
  Disbursed: "Your benefit has been released — this claim is complete.",
};

function relativeDateLabel(isoDate) {
  const diffDays = Math.floor((Date.now() - new Date(isoDate).getTime()) / 86400000);
  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  const weeks = Math.floor(diffDays / 7);
  if (weeks < 5) return `${weeks} week${weeks > 1 ? "s" : ""} ago`;
  const months = Math.floor(diffDays / 30);
  return `${months} month${months > 1 ? "s" : ""} ago`;
}

const ACTIONABLE_STATUSES = new Set(["Action Required", "Documents Required", "Draft"]);

function SummaryStat({ label, value, highlight = false }) {
  return (
    <div className="flex flex-col items-center gap-0.5 px-2 text-center">
      <span className={`tabular-mono text-lg font-semibold ${highlight ? "text-brand-700 dark:text-brand-400" : "text-ink dark:text-white"}`}>
        {value}
      </span>
      <span className="text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">{label}</span>
    </div>
  );
}

function MyClaims() {
  usePageTitle("My Claims");
  const navigate = useNavigate();
  const { token } = useAuth();
  const [status, setStatus] = useState("loading");
  const [claims, setClaims] = useState([]);
  const [page, setPage] = useState(1);

  const fetchClaims = useCallback(async () => {
    if (!token) { setStatus("ready"); return; }
    setStatus("loading");
    try {
      const data = await apiRequest("/claims", {
        headers: { Authorization: `Bearer ${token}` },
      });

      /*
        Backend returns: claims: [{ _id, scheme: { _id, name, estimatedBenefit, category, application.processingTime },
        status, applicationId, createdAt, updatedAt }]
        Map to ClaimCard props.
      */
      const records = (data.claims || []).map((c) => ({
        slug: c.scheme?._id || c._id,
        title: c.scheme?.name || "Unknown Scheme",
        status: c.status,
        processingTime: c.scheme?.application?.processingTime || "--",
        nextAction: STATUS_NEXT_ACTION[c.status] || "Check the scheme portal for current status.",
        appliedLabel: relativeDateLabel(c.createdAt),
        updatedLabel: relativeDateLabel(c.updatedAt),
      }));

      setClaims(records);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [token]);

  useEffect(() => { fetchClaims(); }, [fetchClaims]);

  const summary = useMemo(() => {
    const approved = claims.filter((c) => c.status === "Approved" || c.status === "Disbursed").length;
    const inProgress = claims.filter((c) => c.status === "Submitted" || c.status === "Under Review").length;
    const needsAction = claims.filter((c) => ACTIONABLE_STATUSES.has(c.status)).length;
    return { total: claims.length, approved, inProgress, needsAction };
  }, [claims]);

  const totalPages = Math.max(1, Math.ceil(claims.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleClaims = claims.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <ClipboardList className="h-3.5 w-3.5" />
            Your Application Tracker
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">My Claims</h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            Every application you&apos;ve started or submitted — where it stands, and what happens next.
          </p>
        </div>

        {status === "loading" && <ClaimsSkeleton />}

        {status === "error" && (
          <EmptyState icon={AlertTriangle} title="We couldn't load your claims"
            description="Something went wrong on our end. Please check your connection and try again."
            actionLabel="Retry" onAction={fetchClaims} />
        )}

        {status === "ready" && claims.length === 0 && (
          <EmptyState icon={ClipboardList} title="You haven't submitted any applications yet"
            description="Discover schemes you're eligible for and start your first claim."
            actionLabel="Explore Schemes" onAction={() => navigate("/discover")} />
        )}

        {status === "ready" && claims.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-gray-100 bg-white p-4 sm:justify-start sm:gap-1 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
              <SummaryStat label="Total Claims" value={summary.total} />
              <div className="h-9 w-px bg-gray-100 dark:bg-white/[0.06]" />
              <SummaryStat label="In Progress" value={summary.inProgress} />
              <div className="h-9 w-px bg-gray-100 dark:bg-white/[0.06]" />
              <SummaryStat label="Approved" value={summary.approved} />
              <div className="h-9 w-px bg-gray-100 dark:bg-white/[0.06]" />
              <SummaryStat label="Needs Action" value={summary.needsAction} highlight={summary.needsAction > 0} />
            </div>

            <div className="flex flex-col gap-8">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                {visibleClaims.map((claim) => (
                  <ClaimCard key={claim.slug} {...claim} />
                ))}
              </div>
              <Pagination page={currentPage} totalPages={totalPages} onChange={setPage} />
            </div>

            <Card className="flex flex-col items-center gap-4 p-8 text-center sm:flex-row sm:justify-between sm:text-left">
              <div className="flex flex-col gap-1">
                <span className="flex items-center justify-center gap-2 text-sm font-semibold text-ink sm:justify-start">
                  <Compass className="h-4 w-4 text-brand-600 dark:text-brand-400" strokeWidth={2} />
                  Keep exploring
                </span>
                <p className="text-sm text-gray-500 dark:text-[#B5B5B5]">
                  Found something new? Start another claim any time — there is no limit to how many schemes you can apply for.
                </p>
              </div>
              <Button as={Link} to="/discover" variant="secondary" className="w-full shrink-0 sm:w-auto">
                Explore Schemes <ArrowRight className="h-4 w-4" />
              </Button>
            </Card>
          </>
        )}
      </Container>
    </Section>
  );
}

function ClaimsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 shrink-0 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
              <div className="flex flex-col gap-2 pt-0.5">
                <div className="h-4 w-32 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
                <div className="h-3 w-40 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
              </div>
            </div>
            <div className="h-6 w-20 shrink-0 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          </div>
          <div className="h-8 w-full animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-14 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-16 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-9 w-full animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
        </Card>
      ))}
    </div>
  );
}

export default MyClaims;
