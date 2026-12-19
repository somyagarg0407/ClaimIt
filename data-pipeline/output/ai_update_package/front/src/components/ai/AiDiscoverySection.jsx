import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ExternalLink,
  FileText,
  Info,
  LogIn,
  SearchX,
  ShieldAlert,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import {
  COMPATIBILITY_META,
  getFallbackNotice,
} from "@/lib/ai";
import { cn } from "@/lib/utils";

const SUGGESTED_QUERIES = [
  "I am a 21-year-old undergraduate student from Madhya Pradesh with family income ₹1,50,000 in OBC category looking for scholarships.",
  "I am a farmer looking for direct income support schemes.",
  "I want collateral-free business loans to expand my small enterprise.",
  "Health insurance support for a low-income family.",
];

function AiDiscoverySection() {
  const { token, isAuthenticated } = useAuth();

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("idle"); // idle | loading | ready | error
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState(null);

  async function runDiscovery(inputQuery) {
    const trimmed = (inputQuery ?? query).trim();
    if (trimmed.length < 3 || !token) return;

    setStatus("loading");
    setErrorMsg("");
    try {
      const res = await apiRequest("/ai/scheme-discovery", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: trimmed, language: "English" }),
      });
      setResult(res.data);
      setStatus("ready");
    } catch (err) {
      setErrorMsg(
        err.message || "Could not complete AI discovery right now. Please try again."
      );
      setStatus("error");
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    runDiscovery(query);
  }

  function handleSuggestionClick(text) {
    setQuery(text);
    if (token) {
      runDiscovery(text);
    }
  }

  const fallbackNotice = result?.fallbackUsed
    ? getFallbackNotice(result.fallbackReason)
    : null;

  return (
    <Card className="flex flex-col gap-6 border-brand-100 p-6 sm:p-8 dark:border-brand-600/20">
      {/* Header */}
      <div className="flex flex-col gap-2">
        <Badge variant="soft" className="w-fit">
          <ClaimItAiIcon className="h-3.5 w-3.5" />
          ClaimIt AI Discovery
        </Badge>
        <h2 className="font-display text-xl font-bold text-ink sm:text-2xl dark:text-white">
          Find Government Schemes with AI
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
          Tell us about yourself and what kind of support you&apos;re looking for. ClaimIt AI will help discover relevant government schemes.
        </p>
      </div>

      {/* Form or Sign-in Prompt */}
      {!isAuthenticated ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-gray-100 bg-gray-50/70 p-4 sm:flex-row sm:items-center dark:border-white/[0.06] dark:bg-white/[0.03]">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-ink dark:text-white">
              Sign in to use AI Scheme Discovery
            </span>
            <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
              ClaimIt AI combines your natural-language query with your saved profile and official eligibility rules.
            </span>
          </div>
          <Button as={Link} to="/login" size="sm" className="shrink-0">
            <LogIn className="h-4 w-4" />
            Log In
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <textarea
              rows={2}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={600}
              placeholder="Example: I am a college student from Madhya Pradesh looking for scholarships..."
              aria-label="Describe your requirements for AI scheme discovery"
              className="flex-1 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm leading-relaxed text-ink placeholder:text-gray-400 transition-colors focus:border-brand-400 focus:outline-none dark:border-white/[0.08] dark:bg-[#111111] dark:text-white dark:placeholder:text-[#8A8A8A] dark:focus:border-brand-500"
            />
            <Button
              type="submit"
              disabled={status === "loading" || query.trim().length < 3}
              className="shrink-0 sm:h-auto sm:px-6"
            >
              <ClaimItAiIcon className="h-4 w-4" />
              {status === "loading" ? "Searching..." : "Discover Schemes with AI"}
            </Button>
          </div>

          {/* Suggested Prompts */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-gray-400 dark:text-[#8A8A8A]">
              Suggested questions:
            </span>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_QUERIES.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => handleSuggestionClick(suggestion)}
                  className="rounded-full border border-gray-200 bg-gray-50/70 px-3 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:border-brand-300 hover:bg-brand-25 hover:text-brand-800 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#B5B5B5] dark:hover:border-brand-500/40 dark:hover:bg-brand-600/10 dark:hover:text-brand-300"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        </form>
      )}

      {/* Loading State */}
      {status === "loading" && (
        <div className="flex flex-col gap-4 rounded-xl border border-gray-100 bg-gray-50/50 p-5 dark:border-white/[0.06] dark:bg-white/[0.02]">
          <div className="flex items-center gap-2 text-xs font-medium text-brand-700 dark:text-brand-400">
            <ClaimItAiIcon className="h-4 w-4 animate-pulse" />
            Analyzing your requirements and checking eligibility rules...
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="h-40 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]"
              />
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {status === "error" && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:flex-row sm:items-center dark:border-white/[0.08] dark:bg-white/[0.03]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ink dark:text-white" />
            <p className="text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
              {errorMsg}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => runDiscovery(query)}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Results State */}
      {status === "ready" && result && (
        <div className="flex flex-col gap-5 border-t border-gray-100 pt-5 dark:border-white/[0.06]">
          {fallbackNotice && (
            <div className="flex items-start gap-2 rounded-xl border border-gray-200 bg-gray-50/80 px-3.5 py-2.5 text-xs text-gray-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#B5B5B5]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" />
              <span>{fallbackNotice}</span>
            </div>
          )}

          {/* Summary & Extracted Context */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={result.aiUsed ? "soft" : "outline"} size="sm">
                {result.aiUsed ? "AI Assisted" : "Deterministic Fallback"}
              </Badge>
            </div>
            <p className="text-sm font-medium leading-relaxed text-ink dark:text-white">
              {result.summary}
            </p>

            {result.missingInformation?.length > 0 && (
              <p className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                Missing profile details to refine matches:{" "}
                <span className="font-medium text-ink dark:text-white">
                  {result.missingInformation.join(", ")}
                </span>{" "}
                —{" "}
                <Link
                  to="/profile"
                  className="font-semibold text-brand-700 hover:underline dark:text-brand-400"
                >
                  Complete Profile
                </Link>
              </p>
            )}
          </div>

          {/* Empty Results */}
          {result.schemes?.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-200 px-6 py-10 text-center dark:border-white/[0.08]">
              <SearchX className="h-6 w-6 text-gray-400 dark:text-[#8A8A8A]" />
              <p className="text-sm font-semibold text-ink dark:text-white">
                No matching schemes found in ClaimIt
              </p>
              <p className="max-w-md text-xs text-gray-500 dark:text-[#B5B5B5]">
                Try describing your age, state, occupation, or the kind of support you need (e.g. scholarship, farmer support, healthcare, housing, or business loan).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {result.schemes.map((item) => {
                const compat =
                  COMPATIBILITY_META[item.eligibilityCompatibility] ||
                  COMPATIBILITY_META["Potentially Eligible"];
                const CompatIcon = compat.icon;
                const categories = Array.isArray(item.category)
                  ? item.category
                  : [item.category].filter(Boolean);

                return (
                  <Card
                    key={item.schemeId}
                    className="flex flex-col justify-between gap-4 p-5"
                  >
                    <div className="flex flex-col gap-3.5">
                      {/* Title & Eligibility Compatibility */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap gap-1.5">
                            {categories.map((cat) => (
                              <Badge key={cat} variant="outline" size="sm">
                                {cat}
                              </Badge>
                            ))}
                            {item.verificationStatus === "unverified" && (
                              <Badge variant="outline" size="sm">
                                PDF-Supported · Verify Officially
                              </Badge>
                            )}
                          </div>
                          <h3 className="font-display text-base font-semibold text-ink dark:text-white">
                            {item.name}
                          </h3>
                          <span className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-[#8A8A8A]">
                            <Building2 className="h-3.5 w-3.5 shrink-0" />
                            {item.department}
                          </span>
                        </div>

                        <Badge
                          variant={compat.badgeVariant}
                          size="sm"
                          className={cn("shrink-0", compat.badgeClass)}
                        >
                          <CompatIcon className="h-3 w-3" />
                          {item.eligibilityCompatibility}
                        </Badge>
                      </div>

                      {/* Benefit */}
                      <div className="min-w-0 rounded-xl bg-gray-50/70 px-3.5 py-2.5 dark:bg-white/[0.04]">
                        <span className="block text-[11px] font-medium uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
                          Benefit
                        </span>
                        <span
                          title={item.estimatedBenefit}
                          className="mt-0.5 line-clamp-2 break-words text-sm font-semibold text-ink dark:text-white"
                        >
                          {item.estimatedBenefit}
                        </span>
                      </div>

                      {/* Match Explanation */}
                      <p className="text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                        {item.matchExplanation}
                      </p>

                      {/* Important Conditions / Manual Verification */}
                      {item.manualVerificationConditions?.length > 0 && (
                        <div className="flex items-start gap-2 rounded-xl border border-brand-200 bg-brand-25/50 p-3 text-xs text-brand-800 dark:border-brand-600/30 dark:bg-brand-600/10 dark:text-brand-300">
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            <strong>Manual verification:</strong>{" "}
                            {item.manualVerificationConditions[0]}
                          </span>
                        </div>
                      )}

                      {/* Missing Info */}
                      {item.missingInformation?.length > 0 && (
                        <p className="text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                          <strong>Missing info:</strong>{" "}
                          {item.missingInformation.join(", ")}
                        </p>
                      )}

                      {/* Required Documents */}
                      {item.requiredDocuments?.length > 0 && (
                        <div className="flex items-start gap-1.5 text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700 dark:text-brand-400" />
                          <span>
                            <strong>Documents:</strong>{" "}
                            {item.requiredDocuments.join(", ")}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-col gap-2 border-t border-gray-100 pt-3.5 sm:flex-row dark:border-white/[0.06]">
                      <Button
                        as={Link}
                        to={`/schemes/${item.schemeId}`}
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                      >
                        View Details
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                      {item.applicationPortal && (
                        <Button
                          as="a"
                          href={item.applicationPortal}
                          target="_blank"
                          rel="noopener noreferrer"
                          variant="outline"
                          size="sm"
                          className="flex-1"
                        >
                          Official Portal
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Closed / Expired / Upcoming Schemes (Shown Separately) */}
          {result.closedOrExpiredSchemes?.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-gray-50/60 p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-ink dark:text-white">
                  Closed, Expired, or Upcoming Schemes (Not Currently Open)
                </span>
                <span className="text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                  These schemes matched your topic but are not currently accepting applications.
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {result.closedOrExpiredSchemes.map((item) => (
                  <div
                    key={item.schemeId}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-gray-100 bg-white p-3.5 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-ink dark:text-white">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-[#8A8A8A]">
                          {item.department}
                        </p>
                      </div>
                      <Badge variant="outline" size="sm" className="shrink-0">
                        {item.availabilityStatus}
                      </Badge>
                    </div>
                    {item.closedReason && (
                      <p className="text-[11px] text-gray-500 dark:text-[#B5B5B5]">
                        {item.closedReason}
                      </p>
                    )}
                    <Link
                      to={`/schemes/${item.schemeId}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400"
                    >
                      View Scheme Details
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Suggested Follow-up Questions */}
          {result.followUpQuestions?.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-xl bg-gray-50/70 p-3.5 dark:bg-white/[0.03]">
              <span className="text-xs font-semibold text-ink dark:text-white">
                Helpful details you can add:
              </span>
              <ul className="flex flex-col gap-1">
                {result.followUpQuestions.map((q, idx) => (
                  <li
                    key={idx}
                    className="text-xs text-gray-600 dark:text-[#B5B5B5]"
                  >
                    • {q}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-gray-400 dark:text-[#8A8A8A]">
            {result.disclaimer}
          </p>
        </div>
      )}
    </Card>
  );
}

export { AiDiscoverySection };
