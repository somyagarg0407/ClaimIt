import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/shared/EmptyState";
import { StartTrackingDialog } from "@/components/claims/StartTrackingDialog";
import {
  RelatedSchemesSection,
  SchemeBenefitsSection,
  SchemeDetailHeader,
  SchemeDocumentsSection,
  SchemeEligibilitySection,
  SchemeHowToApplySection,
  SchemeOverviewSection,
  SchemeSidebar,
} from "@/components/schemes/SchemeDetailSections";
import { normalizeSchemeDetails } from "@/lib/schemeNormalizer";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";

function SchemeDetails() {
  const { slug: id } = useParams(); // param is named "slug" in App.jsx routes, holds MongoDB _id
  const navigate = useNavigate();
  const { token } = useAuth();
  const { refreshNotifications } = useNotifications();
  const toast = useToast();

  const [scheme, setScheme] = useState(null);
  const [relatedSchemes, setRelatedSchemes] = useState([]);
  const [status, setStatus] = useState("loading"); // "loading" | "error" | "notfound" | "ready"
  const [bookmarked, setBookmarked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [trackedClaim, setTrackedClaim] = useState(null);
  const [trackDialogOpen, setTrackDialogOpen] = useState(false);
  const [startingTrack, setStartingTrack] = useState(false);
  const [aiExplanation, setAiExplanation] = useState(null);
  const [explainingAi, setExplainingAi] = useState(false);

  const normalized = useMemo(() => normalizeSchemeDetails(scheme), [scheme]);

  usePageTitle(scheme ? scheme.name : "Scheme Details");

  useEffect(() => {
    if (!id) {
      setStatus("notfound");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    setAiExplanation(null);
    setRelatedSchemes([]);

    apiRequest(`/schemes/${id}`)
      .then((data) => {
        if (cancelled) return;
        const loaded = data.scheme;
        setScheme(loaded);
        setStatus("ready");

        const primaryCat = Array.isArray(loaded?.category)
          ? loaded.category[0]
          : loaded?.category;
        if (primaryCat) {
          apiRequest(
            `/schemes?category=${encodeURIComponent(primaryCat)}&limit=4`
          )
            .then((relData) => {
              if (cancelled) return;
              const filtered = (relData.schemes || [])
                .filter((s) => s._id !== loaded._id)
                .slice(0, 3);
              setRelatedSchemes(filtered);
            })
            .catch(() => {
              // Related schemes are non-critical
            });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 404) setStatus("notfound");
        else setStatus("error");
      });

    return () => {
      cancelled = true;
    };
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
        toast.info("Removed from My Schemes", scheme?.name, {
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
                toast.success("Saved back to My Schemes", scheme?.name);
              } catch (undoErr) {
                if (undoErr.status === 409) setBookmarked(true);
                else toast.error("Could not restore bookmark", undoErr.message);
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
        toast.success(
          "Saved to My Schemes",
          "You can start tracking it anytime from My Schemes or here."
        );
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

  async function handleExplainEligibility(scrollToPanel = false) {
    if (!token) {
      navigate("/login");
      return;
    }
    if (!id) return;

    if (scrollToPanel) {
      document
        .getElementById("eligibility-section")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }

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
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
        <Container className="flex flex-col gap-8">
          <div className="h-5 w-32 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
          <div className="h-32 w-full animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
            <div className="flex flex-col gap-6">
              <div className="h-44 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
              <div className="h-56 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
            </div>
            <div className="h-96 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
          </div>
        </Container>
      </Section>
    );
  }

  if (status === "notfound" || status === "error" || !scheme || !normalized) {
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

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-10">
        <Link
          to="/discover"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-gray-500 transition-colors duration-200 hover:text-brand-700 dark:text-[#B5B5B5] dark:hover:text-brand-400"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          Back to Discover
        </Link>

        {/* 1. Standardized Scheme Header */}
        <SchemeDetailHeader normalized={normalized} />

        {/* Main 2-Column Template */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
          <div className="flex min-w-0 flex-col gap-10">
            {/* 2. Overview */}
            <SchemeOverviewSection overview={normalized.overview} />

            {/* 3. Key Benefits */}
            <SchemeBenefitsSection
              benefits={normalized.benefits}
              tierBenefits={normalized.tierBenefits}
            />

            {/* 4. Eligibility Criteria + AI Explanation */}
            <SchemeEligibilitySection
              eligibility={normalized.eligibility}
              aiExplanation={aiExplanation}
              explainingAi={explainingAi}
              onExplainEligibility={() => handleExplainEligibility(false)}
            />

            {/* 5. Required Documents */}
            <SchemeDocumentsSection
              documentsData={normalized.documents}
              applicationPortal={normalized.officialLinks.applicationPortal}
            />

            {/* 6. How to Apply */}
            <SchemeHowToApplySection howToApply={normalized.howToApply} />

            {/* Tags */}
            {normalized.tags.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                  Related Topics
                </h2>
                <div className="flex flex-wrap gap-2">
                  {normalized.tags.map((tag) => (
                    <Badge key={tag} variant="outline" size="sm">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* 7. Application Information & 8. User Actions */}
          <SchemeSidebar
            normalized={normalized}
            trackedClaim={trackedClaim}
            bookmarked={bookmarked}
            saving={saving}
            explainingAi={explainingAi}
            onOpenTrackDialog={handleOpenTrackDialog}
            onBookmark={handleBookmark}
            onExplainEligibility={() => handleExplainEligibility(true)}
          />
        </div>

        {/* Related Schemes */}
        <RelatedSchemesSection schemes={relatedSchemes} />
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

export default SchemeDetails;
