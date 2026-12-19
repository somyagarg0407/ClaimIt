import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2, Circle, RotateCcw, AlertCircle, FileText, ArrowRight } from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import { EligibilityExplanationPanel } from "@/components/ai/EligibilityExplanationPanel";

function Eligibility() {
  usePageTitle("Eligibility");
  const { token } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [apiError, setApiError] = useState("");
  const [explanations, setExplanations] = useState({});
  const [explainingId, setExplainingId] = useState(null);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    fetchEligibility();
  }, [token]);

  async function fetchEligibility() {
    setLoading(true);
    setApiError("");
    try {
      const data = await apiRequest("/eligibility", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setResult(data);
    } catch (err) {
      setApiError(err.message || "Failed to check eligibility. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleExplainScheme(schemeId) {
    if (!token || !schemeId) return;
    if (explanations[schemeId]) {
      setExplanations((prev) => {
        const copy = { ...prev };
        delete copy[schemeId];
        return copy;
      });
      return;
    }

    setExplainingId(schemeId);
    try {
      const res = await apiRequest("/ai/eligibility-explanation", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schemeId, language: "English" }),
      });
      setExplanations((prev) => ({
        ...prev,
        [schemeId]: res.data,
      }));
    } catch (err) {
      toast.error(
        "Could not generate explanation",
        err.message || "Please try again."
      );
    } finally {
      setExplainingId(null);
    }
  }

  if (!token) {
    return (
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
        <Container className="flex flex-col items-center justify-center gap-6 text-center min-h-[50vh]">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400">
            <AlertCircle className="h-8 w-8" />
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold text-ink dark:text-white">Sign in required</h1>
            <p className="text-gray-500 dark:text-[#B5B5B5]">Please log in to check your personalized eligibility.</p>
          </div>
          <Button onClick={() => navigate("/login")}>Log In</Button>
        </Container>
      </Section>
    );
  }

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-10">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <ClaimItAiIcon className="h-3.5 w-3.5" />
            Eligibility Check
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Your Eligible Schemes
          </h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            We check your saved profile against every scheme&apos;s official criteria to find what you qualify for.
          </p>
        </div>

        <div className="mx-auto w-full max-w-3xl flex flex-col gap-6">
          {apiError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400">
              {apiError}
            </div>
          )}

          {loading && (
            <Card className="flex flex-col items-center justify-center gap-4 p-12 text-center">
              <div className="h-12 w-12 animate-pulse rounded-full bg-brand-50 dark:bg-brand-600/10" />
              <p className="text-sm font-medium text-gray-500 dark:text-[#B5B5B5]">Evaluating your profile against all schemes…</p>
            </Card>
          )}

          {result && result.status === "incomplete_profile" && (
            <Card className="flex flex-col gap-5 p-8 border-amber-200 dark:border-amber-900/50">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-6 w-6 text-amber-500" />
                <h2 className="font-display text-lg font-semibold text-ink dark:text-white">Profile Incomplete</h2>
              </div>
              <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                To determine your exact eligibility, the system needs all required criteria. Please complete these fields in your profile:
              </p>
              <ul className="flex flex-col gap-2">
                {(result.missingProfileFields || []).map((field) => (
                  <li key={field} className="flex items-center gap-2 text-sm font-medium text-ink dark:text-white capitalize">
                    <Circle className="h-3.5 w-3.5 shrink-0 text-gray-300" />
                    {field.replace(/([A-Z])/g, " $1").toLowerCase()}
                  </li>
                ))}
              </ul>
              <div className="flex gap-3 mt-2">
                <Button as={Link} to="/profile" className="flex-1">
                  Complete Profile <ArrowRight className="h-4 w-4" />
                </Button>
                <Button type="button" variant="ghost" onClick={fetchEligibility}>
                  <RotateCcw className="h-4 w-4" /> Refresh
                </Button>
              </div>
            </Card>
          )}

          {result && result.status === "not_eligible" && (
            <Card className="flex flex-col gap-4 p-10 text-center">
              <h2 className="font-display text-lg font-semibold text-ink dark:text-white">No Schemes Found</h2>
              <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                Based on your current saved profile, no active schemes matched all criteria perfectly. 
                Eligibility rules are strict (exact matches for age, gender, state, income, etc.).
              </p>
              <div className="flex justify-center gap-3 mt-4">
                <Button as={Link} to="/profile" variant="secondary">Update Profile</Button>
                <Button as={Link} to="/discover" variant="outline">Browse All Schemes</Button>
              </div>
            </Card>
          )}

          {result && result.status === "eligible" && (
            <>
              <Card className="flex flex-col gap-4 p-6 bg-brand-50/50 dark:bg-brand-900/10 border-brand-100 dark:border-brand-800/30">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-brand-600 dark:text-brand-400" />
                    <h2 className="font-display text-lg font-semibold text-brand-900 dark:text-brand-300">
                      {result.data?.length || 0} Eligible Scheme{result.data?.length !== 1 ? "s" : ""}
                    </h2>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={fetchEligibility}>
                    <RotateCcw className="h-3.5 w-3.5" /> Refresh
                  </Button>
                </div>
                <p className="text-xs text-gray-500 dark:text-brand-400/80">
                  Calculated using your saved profile. If your situation changes, update your profile to see new matches.
                </p>
              </Card>

              <div className="grid grid-cols-1 gap-6 mt-2">
                {(result.data || []).map((scheme) => (
                  <Card key={scheme.schemeId} className="flex flex-col gap-4 p-6">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="flex flex-col gap-1">
                        <h3 className="font-display text-base font-semibold text-ink dark:text-white">{scheme.name}</h3>
                        <p className="text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">{scheme.department}</p>
                      </div>
                    </div>

                    {scheme.shortDescription && (
                      <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">{scheme.shortDescription}</p>
                    )}

                    {scheme.reasons && scheme.reasons.length > 0 && (
                      <ul className="flex flex-col gap-1.5 bg-gray-50/50 dark:bg-white/[0.02] p-4 rounded-xl">
                        <p className="text-xs font-semibold text-ink dark:text-white mb-1">Why you qualify:</p>
                        {scheme.reasons.map((reason, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                            {reason}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 mt-2 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06]">
                      <div className="flex min-w-0 flex-col">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Benefit</span>
                        <span
                          title={scheme.estimatedBenefit}
                          className="line-clamp-2 break-words text-sm font-semibold text-ink dark:text-white"
                        >
                          {scheme.estimatedBenefit}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={explainingId === scheme.schemeId}
                          onClick={() => handleExplainScheme(scheme.schemeId)}
                        >
                          <ClaimItAiIcon className="h-3.5 w-3.5" />
                          {explainingId === scheme.schemeId
                            ? "Explaining..."
                            : explanations[scheme.schemeId]
                            ? "Hide AI Explanation"
                            : "Explain My Eligibility with AI"}
                        </Button>
                        <Button as={Link} to={`/schemes/${scheme.schemeId}`} variant="secondary" size="sm" className="shrink-0">
                          View Details <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {explanations[scheme.schemeId] && (
                      <EligibilityExplanationPanel
                        explanation={explanations[scheme.schemeId]}
                      />
                    )}
                  </Card>
                ))}
              </div>
            </>
          )}
        </div>
      </Container>
    </Section>
  );
}

export default Eligibility;
