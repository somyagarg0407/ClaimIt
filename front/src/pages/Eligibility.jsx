import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  RotateCcw,
  Sparkles,
  AlertCircle,
  FileText,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { ProgressSteps } from "@/components/ui/ProgressSteps";
import { EmptyState } from "@/components/shared/EmptyState";
import { FILTER_FIELDS } from "@/components/shared/FilterPanel";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

const FIELD_BY_KEY = Object.fromEntries(FILTER_FIELDS.map((f) => [f.key, f]));

// Discover's FilterPanel doesn't have Education/Minority/Disability fields yet.
// These are defined locally for the self-assessment UI.
const LOCAL_FIELDS = {
  education: {
    label: "Education",
    options: ["Any Level", "Below 10th", "10th Pass", "12th Pass", "Undergraduate", "Postgraduate", "Doctorate"],
  },
  minority: {
    label: "Minority Status",
    options: ["Not Applicable", "Muslim", "Christian", "Sikh", "Buddhist", "Parsi", "Jain"],
  },
  disability: {
    label: "Disability",
    options: ["None", "Below 40%", "40% - 79%", "80% and Above"],
  },
};

function getField(key) {
  return LOCAL_FIELDS[key] || FIELD_BY_KEY[key];
}

const DEFAULT_FORM = {
  age: "Any Age",
  gender: "Any Gender",
  state: "All States",
  occupation: "Any Occupation",
  income: "Any Income",
  education: "Any Level",
  category: "All Categories",
  minority: "Not Applicable",
  disability: "None",
};

const STEPS = [
  { title: "About You", fields: ["age", "gender", "state", "occupation"], required: ["age", "state", "occupation"] },
  { title: "Financial & Education", fields: ["income", "education"], required: ["income"] },
  { title: "Preferences", fields: ["category", "minority", "disability"], required: ["category"] },
];

const REQUIRED_FIELD_MESSAGE = "This helps us give you an accurate result.";

function validateStep(stepIndex, form) {
  const step = STEPS[stepIndex];
  const errors = {};
  step.required.forEach((key) => {
    if (form[key] === DEFAULT_FORM[key]) {
      errors[key] = REQUIRED_FIELD_MESSAGE;
    }
  });
  return errors;
}

/*
  The eligibility result comes from GET /api/eligibility, which evaluates
  the user's SAVED PROFILE — not the form inputs above.

  The multi-step form acts as a self-assessment/preview. When the user
  submits, we call the backend which checks their actual stored profile.
  This means the form helps users understand the criteria, but the real
  eligibility is calculated from the profile they set in /profile.
*/
function Eligibility() {
  usePageTitle("Eligibility");
  const { token } = useAuth();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [apiError, setApiError] = useState("");

  function handleFieldChange(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function handleNext() {
    const stepErrors = validateStep(step, form);
    if (Object.keys(stepErrors).length > 0) { setErrors(stepErrors); return; }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function handleBack() { setStep((s) => Math.max(s - 1, 0)); }

  async function handleSubmit(e) {
    e.preventDefault();
    const stepErrors = validateStep(step, form);
    if (Object.keys(stepErrors).length > 0) { setErrors(stepErrors); return; }

    if (!token) {
      setApiError("You must be logged in to check your eligibility.");
      return;
    }

    setLoading(true);
    setApiError("");
    try {
      /*
        GET /api/eligibility uses the user's saved profile (not form inputs).
        Response: { status, profileComplete, missingProfileFields, data: [...schemes] }
        status: "incomplete_profile" | "not_eligible" | "eligible"
      */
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

  function handleRetake() {
    setStep(0);
    setForm(DEFAULT_FORM);
    setErrors({});
    setResult(null);
    setApiError("");
  }

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-10">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <Sparkles className="h-3.5 w-3.5" />
            Eligibility Check
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Check Your Eligibility
          </h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            Answer a few quick questions and we'll check your saved profile against every scheme
            in the database.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start">
          <Card className="flex flex-col gap-6 p-8 sm:p-10">
            <ProgressSteps steps={STEPS.map((s) => s.title)} current={step} />

            {apiError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400">
                {apiError}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
              <motion.div key={step} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                {STEPS[step].fields.map((key) => {
                  const field = key === "category"
                    ? { ...FIELD_BY_KEY.category, options: FIELD_BY_KEY.category.options.slice(1) }
                    : getField(key);
                  return (
                    <Select key={key} label={field.label} value={form[key]}
                      onChange={(e) => handleFieldChange(key, e.target.value)}
                      options={field.options} error={errors[key]}
                      className={STEPS[step].fields.length === 1 ? "sm:col-span-2" : undefined} />
                  );
                })}
              </motion.div>

              <div className="flex items-center justify-between border-t border-gray-100 pt-6 dark:border-white/[0.06]">
                {step > 0 ? (
                  <Button type="button" variant="ghost" onClick={handleBack}>
                    <ArrowLeft className="h-4 w-4" /> Back
                  </Button>
                ) : <span />}

                {step < STEPS.length - 1 ? (
                  <Button type="button" onClick={handleNext}>
                    Continue <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="submit" disabled={loading}>
                    {loading ? "Checking…" : "Check Eligibility"}
                    {!loading && <Sparkles className="h-4 w-4" />}
                  </Button>
                )}
              </div>
            </form>
          </Card>

          {/* Result panel */}
          <div className="flex flex-col gap-6">
            {!result && !loading && (
              <Card className="flex flex-col gap-4 p-8 text-center">
                <Sparkles className="mx-auto h-10 w-10 text-brand-500" />
                <p className="text-sm font-medium text-gray-500 dark:text-[#B5B5B5]">
                  Complete the steps to see your eligibility results.
                </p>
                <p className="text-xs text-gray-400 dark:text-[#8A8A8A]">
                  Your results are based on your saved profile. Keep it up to date in{" "}
                  <Link to="/profile" className="underline hover:text-brand-600">Profile</Link> for the most accurate matches.
                </p>
              </Card>
            )}

            {loading && (
              <Card className="flex flex-col items-center gap-4 p-8 text-center">
                <div className="h-12 w-12 animate-pulse rounded-full bg-brand-50 dark:bg-brand-600/10" />
                <p className="text-sm font-medium text-gray-500 dark:text-[#B5B5B5]">Checking your eligibility…</p>
              </Card>
            )}

            {result && result.status === "incomplete_profile" && (
              <Card className="flex flex-col gap-5 p-8">
                <div className="flex items-center gap-3">
                  <AlertCircle className="h-6 w-6 text-amber-500" />
                  <h2 className="font-display text-lg font-semibold text-ink dark:text-white">Profile Incomplete</h2>
                </div>
                <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                  To check your eligibility, please complete these fields in your profile:
                </p>
                <ul className="flex flex-col gap-2">
                  {(result.missingProfileFields || []).map((field) => (
                    <li key={field} className="flex items-center gap-2 text-sm font-medium text-ink dark:text-white capitalize">
                      <Circle className="h-3.5 w-3.5 shrink-0 text-gray-300" />
                      {field.replace(/([A-Z])/g, " $1").toLowerCase()}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-3">
                  <Button as={Link} to="/profile" className="flex-1">
                    Complete Profile <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" onClick={handleRetake}>
                    <RotateCcw className="h-4 w-4" /> Retry
                  </Button>
                </div>
              </Card>
            )}

            {result && result.status === "not_eligible" && (
              <>
                <Card className="flex flex-col gap-4 p-8 text-center">
                  <h2 className="font-display text-lg font-semibold text-ink dark:text-white">No Eligible Schemes Found</h2>
                  <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                    Based on your current profile, no schemes matched all criteria. Try updating your profile or
                    browsing all schemes in Discover.
                  </p>
                  <div className="flex justify-center gap-3">
                    <Button as={Link} to="/discover" variant="secondary">Browse All Schemes</Button>
                    <Button type="button" variant="ghost" onClick={handleRetake}>
                      <RotateCcw className="h-4 w-4" /> Retry
                    </Button>
                  </div>
                </Card>
              </>
            )}

            {result && result.status === "eligible" && (
              <>
                <Card className="flex flex-col gap-4 p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-brand-600" />
                      <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                        {result.data?.length || 0} Eligible Scheme{result.data?.length !== 1 ? "s" : ""} Found
                      </h2>
                    </div>
                    <Button type="button" variant="ghost" size="sm" onClick={handleRetake}>
                      <RotateCcw className="h-3.5 w-3.5" /> Retake
                    </Button>
                  </div>
                  <p className="text-xs text-gray-400 dark:text-[#8A8A8A]">
                    Based on your saved profile. Update it in{" "}
                    <Link to="/profile" className="underline hover:text-brand-600">Profile</Link> for updated results.
                  </p>
                </Card>

                {(result.data || []).map((scheme) => (
                  <Card key={scheme.schemeId} className="flex flex-col gap-4 p-6">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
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
                      <ul className="flex flex-col gap-1.5">
                        {scheme.reasons.map((reason, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                            {reason}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex items-center justify-between border-t border-gray-100 pt-3 dark:border-white/[0.06]">
                      <span className="text-sm font-semibold text-ink dark:text-white">{scheme.estimatedBenefit}</span>
                      <Button as={Link} to={`/schemes/${scheme.schemeId}`} variant="secondary" size="sm">
                        View Details <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </>
            )}
          </div>
        </div>
      </Container>
    </Section>
  );
}

export default Eligibility;
