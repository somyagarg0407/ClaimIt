import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

function SchemeDetails() {
  const { slug: id } = useParams();   // param is named "slug" in App.jsx routes, but now holds a MongoDB _id
  const navigate = useNavigate();
  const { token } = useAuth();

  const [scheme, setScheme] = useState(null);
  const [status, setStatus] = useState("loading"); // "loading" | "error" | "notfound" | "ready"
  const [bookmarked, setBookmarked] = useState(false);
  const [saving, setSaving] = useState(false);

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
      } else {
        await apiRequest("/saved-schemes", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ schemeId: id }),
        });
        setBookmarked(true);
      }
    } catch (err) {
      if (err.status === 409) setBookmarked(true);
    } finally {
      setSaving(false);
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
  const primaryCategory = categories[0];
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
                {scheme.officialLinks?.applicationPortal && (
                  <Button as="a" href={scheme.officialLinks.applicationPortal} target="_blank" rel="noopener noreferrer" className="w-full">
                    Apply on Portal
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
                <Button variant="secondary" className="w-full" onClick={handleBookmark} disabled={saving} aria-pressed={bookmarked}>
                  <Bookmark className="h-4 w-4" strokeWidth={2} fill={bookmarked ? "currentColor" : "none"} />
                  {bookmarked ? "Saved" : "Save for later"}
                </Button>
              </div>
            </Card>
          </aside>
        </div>
      </Container>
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
