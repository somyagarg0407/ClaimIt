import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  Sparkles,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { StartTrackingDialog } from "@/components/claims/StartTrackingDialog";
import { EligibilityExplanationPanel } from "@/components/ai/EligibilityExplanationPanel";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";

function SchemeDetails() {
  const { slug: id } = useParams();   // param is named "slug" in App.jsx routes, but now holds a MongoDB _id
  const navigate = useNavigate();
  const { token } = useAuth();
  const { refreshNotifications } = useNotifications();
  const toast = useToast();

  const [scheme, setScheme] = useState(null);
  const [status, setStatus] = useState("loading"); // "loading" | "error" | "notfound" | "ready"
  const [bookmarked, setBookmarked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [trackedClaim, setTrackedClaim] = useState(null);
  const [trackDialogOpen, setTrackDialogOpen] = useState(false);
  const [startingTrack, setStartingTrack] = useState(false);
  const [aiExplanation, setAiExplanation] = useState(null);
  const [explainingAi, setExplainingAi] = useState(false);

  usePageTitle(scheme ? scheme.name : "Scheme Details");

  useEffect(() => {
    if (!id) { setStatus("notfound"); return; }
    setStatus("loading");

    apiRequest(`/schemes/${id}`)
      .then((data) => {
        setScheme(data.scheme);
        setStatus("ready");
      })
      .catch((err) => {
        if (err.status === 404) setStatus("notfound");
        else setStatus("error");
      });
  }, [id]);

  useEffect(() => {
    if (!token || !id) {
      setBookmarked(false);
      setTrackedClaim(null);
      return;
    }

    let cancelled = false;

    Promise.allSettled([
      apiRequest("/saved-schemes", {
        headers: { Authorization: `Bearer ${token}` },
      }),
      apiRequest("/claims", {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]).then(([savedRes, claimsRes]) => {
      if (cancelled) return;

      if (savedRes.status === "fulfilled") {
        const isSaved = (savedRes.value.data || []).some(
          (item) => item.scheme?._id === id || item.scheme === id
        );
        setBookmarked(isSaved);
      }

      if (claimsRes.status === "fulfilled") {
        const existing = (claimsRes.value.claims || []).find(
          (c) => c.scheme?._id === id || c.scheme === id
        );
        setTrackedClaim(existing || null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [id, token]);

  async function handleBookmark() {
    if (!token) { navigate("/login"); return; }
    setSaving(true);
    try {
      if (bookmarked) {
        await apiRequest(`/saved-schemes/${id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        setBookmarked(false);
        toast.info("Removed from My Schemes");
      } else {
        await apiRequest("/saved-schemes", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ schemeId: id }),
        });
        setBookmarked(true);
        toast.success("Saved to My Schemes", "You can start tracking it anytime from My Schemes or here.");
      }
    } catch (err) {
      if (err.status === 409) setBookmarked(true);
      else toast.error("Could not update saved schemes", err.message);
    } finally {
      setSaving(false);
    }
  }

  function handleOpenTrackDialog() {
    if (!token) {
      navigate("/login");
      return;
    }
    setTrackDialogOpen(true);
  }

  async function handleStartTracking() {
    if (!token || !id) return;
    setStartingTrack(true);
    try {
      const data = await apiRequest("/claims", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schemeId: id }),
      });
      setTrackedClaim(data.claim);
      setTrackDialogOpen(false);
      refreshNotifications();
      toast.success(
        "Added to My Claims",
        "Tracking started with status Planning to Apply."
      );
    } catch (err) {
      if (err.status === 409 && err.data?.claimId) {
        setTrackedClaim({ _id: err.data.claimId, status: "Planning to Apply" });
        setTrackDialogOpen(false);
        toast.info("Already tracked", "Opening your application tracker.");
      } else {
        toast.error(
          "Could not start tracking",
          err.message || "Please try again."
        );
      }
    } finally {
      setStartingTrack(false);
    }
  }

  async function handleExplainEligibility() {
    if (!token) {
      navigate("/login");
      return;
    }
    if (!id) return;

    setExplainingAi(true);
    try {
      const res = await apiRequest("/ai/eligibility-explanation", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schemeId: id, language: "English" }),
      });
      setAiExplanation(res.data);
    } catch (err) {
      toast.error(
        "Could not explain eligibility",
        err.message || "Please try again."
      );
    } finally {
      setExplainingAi(false);
    }
  }

  if (status === "loading") {
    return (
      <Section className="pt-16 pb-28">
        <Container>
          <div className="flex min-h-[400px] items-center justify-center">
            <p className="text-sm text-gray-500 dark:text-[#B5B5B5]">Loading scheme details...</p>
          </div>
        </Container>
      </Section>
    );
  }

  if (status === "notfound" || status === "error" || !scheme) {
    return (
      <Section className="pt-16 pb-28">
        <Container>
          <EmptyState
            title={status === "error" ? "Could not load scheme" : "Scheme not found"}
            description={
              status === "error"
                ? "There was a problem connecting to the server. Please try again."
                : "This scheme may have been renamed or removed. Head back to Discover to browse all schemes."
            }
            actionLabel="Back to Discover"
            onAction={() => navigate("/discover")}
          />
        </Container>
      </Section>
    );
  }

  const categories = Array.isArray(scheme.category) ? scheme.category : [scheme.category];
  const requiredDocs = scheme.requiredDocuments || [];

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-10">
        <Link to="/discover"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-gray-500 transition-colors duration-200 hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Back to Discover
        </Link>

        {/* Header */}
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
              <FileText className="h-6 w-6" strokeWidth={2} />
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <Badge key={cat} variant="outline" className="w-fit">{cat}</Badge>
                ))}
              </div>
              <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
                {scheme.name}
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                {scheme.description?.shortDescription}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
          {/* Main content */}
          <div className="flex flex-col gap-10">
            {scheme.description?.fullDescription && (
              <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl font-semibold text-ink dark:text-white">Overview</h2>
                <p className="text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                  {scheme.description.fullDescription}
                </p>
              </section>
            )}

            {scheme.eligibility && (
              <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl font-semibold text-ink dark:text-white">Eligibility Criteria</h2>
                <ul className="flex flex-col gap-3">
                  {scheme.eligibility.minAge && (
                    <li className="flex items-start gap-3 text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" strokeWidth={2} />
                      Minimum age: {scheme.eligibility.minAge}{scheme.eligibility.maxAge ? ` - ${scheme.eligibility.maxAge}` : "+"}
                    </li>
                  )}
                  {scheme.eligibility.gender?.length > 0 && (
                    <li className="flex items-start gap-3 text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" strokeWidth={2} />
                      Gender: {scheme.eligibility.gender.join(", ")}
                    </li>
                  )}
                  {scheme.eligibility.states?.length > 0 && (
                    <li className="flex items-start gap-3 text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" strokeWidth={2} />
                      States: {scheme.eligibility.states.join(", ")}
                    </li>
                  )}
                  {scheme.eligibility.occupations?.length > 0 && (
                    <li className="flex items-start gap-3 text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" strokeWidth={2} />
                      Occupations: {scheme.eligibility.occupations.join(", ")}
                    </li>
                  )}
                  {scheme.eligibility.maxAnnualIncome && (
                    <li className="flex items-start gap-3 text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" strokeWidth={2} />
                      Max annual income: ?{scheme.eligibility.maxAnnualIncome.toLocaleString("en-IN")}
                    </li>
                  )}
                  {scheme.eligibility.education?.length > 0 && (
                    <li className="flex items-start gap-3 text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" strokeWidth={2} />
                      Education: {scheme.eligibility.education.join(", ")}
                    </li>
                  )}
                </ul>
              </section>
            )}

            <section className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-gray-50/50 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06] dark:bg-white/[0.03]">
                <div className="flex flex-col gap-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink dark:text-white">
                    <Sparkles className="h-4 w-4 text-brand-700 dark:text-brand-400" />
                    Understand Your Eligibility
                  </span>
                  <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                    Get a personalized breakdown against your profile and see any manual verification rules.
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={explainingAi}
                  onClick={handleExplainEligibility}
                  className="shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {explainingAi
                    ? "Analyzing..."
                    : aiExplanation
                    ? "Refresh AI Explanation"
                    : "Explain My Eligibility with AI"}
                </Button>
              </div>

              {aiExplanation && (
                <EligibilityExplanationPanel explanation={aiExplanation} />
              )}
            </section>

            {requiredDocs.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl font-semibold text-ink dark:text-white">Required Documents</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {requiredDocs.map((doc) => (
                    <div key={doc} className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50/60 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.04]">
                      <FileText className="h-4 w-4 shrink-0 text-brand-600" strokeWidth={2} />
                      <span className="text-sm font-medium text-ink dark:text-white">{doc}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {scheme.tags?.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl font-semibold text-ink dark:text-white">Tags</h2>
                <div className="flex flex-wrap gap-2">
                  {scheme.tags.map((tag) => (
                    <Badge key={tag} variant="outline" size="sm">{tag}</Badge>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Sidebar */}
          <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
            <Card className="flex flex-col gap-5 p-6">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">Estimated Benefit</span>
                <span className="font-display text-xl leading-snug font-semibold text-ink dark:text-white">{scheme.estimatedBenefit}</span>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-gray-100 pt-5 dark:border-white/[0.06]">
                {scheme.application?.processingTime && (
                  <SidebarStat icon={Clock} label="Processing" value={scheme.application.processingTime} />
                )}
                {requiredDocs.length > 0 && (
                  <SidebarStat icon={FileText} label="Documents" value={`${requiredDocs.length} required`} />
                )}
                {scheme.department && (
                  <SidebarStat icon={Building2} label="Department" value={scheme.department} full />
                )}
                {scheme.application?.status && (
                  <SidebarStat icon={CalendarClock} label="Status" value={scheme.application.status} />
                )}
              </div>

              <div className="flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-white/[0.06]">
                {trackedClaim ? (
                  <Button as={Link} to={`/my-claims/${trackedClaim._id}`} className="w-full">
                    <ClipboardList className="h-4 w-4" strokeWidth={2} />
                    View Application Tracker
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="button" onClick={handleOpenTrackDialog} className="w-full">
                    <ClipboardList className="h-4 w-4" strokeWidth={2} />
                    Start Tracking Application
                  </Button>
                )}

                {scheme.officialLinks?.applicationPortal && (
                  <Button
                    as="a"
                    href={scheme.officialLinks.applicationPortal}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="secondary"
                    className="w-full"
                  >
                    Open Official Portal
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                )}

                <Button variant="outline" className="w-full" onClick={handleBookmark} disabled={saving} aria-pressed={bookmarked}>
                  <Bookmark className="h-4 w-4" strokeWidth={2} fill={bookmarked ? "currentColor" : "none"} />
                  {bookmarked ? "Saved in My Schemes" : "Save for later"}
                </Button>
              </div>
            </Card>
          </aside>
        </div>
      </Container>

      <StartTrackingDialog
        open={trackDialogOpen}
        schemeName={scheme.name}
        loading={startingTrack}
        onClose={() => setTrackDialogOpen(false)}
        onConfirm={handleStartTracking}
      />
    </Section>
  );
}

function SidebarStat({ icon: Icon, label, value, full = false }) {
  return (
    <div className={full ? "col-span-2 flex flex-col gap-1" : "flex flex-col gap-1"}>
      <span className="flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">
        <Icon className="h-3.5 w-3.5" strokeWidth={2} />
        {label}
      </span>
      <span className="text-sm font-semibold text-ink dark:text-white">{value}</span>
    </div>
  );
}

export default SchemeDetails;
