import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, CheckCircle2, CircleUserRound } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Select } from "@/components/ui/Select";
import { AccountTabs } from "@/components/shared/AccountTabs";
import { FormSection } from "@/components/shared/FormSection";
import { CategoryChip } from "@/components/shared/CategoryChip";
import { SocialLoginButton } from "@/components/shared/SocialLoginButton";
import { FIELD_BY_KEY } from "@/components/shared/FilterPanel";
import { CATEGORIES } from "@/lib/schemes";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

const SOCIAL_CATEGORY_OPTIONS = [
  "General",
  "OBC",
  "SC",
  "ST",
  "EWS",
  "Other",
];

const EDUCATION_OPTIONS = [
  "Below 10th",
  "10th Pass",
  "12th Pass",
  "Undergraduate",
  "Postgraduate",
  "Doctorate",
];

const LANGUAGE_OPTIONS = [
  "English",
  "Hindi",
  "Tamil",
  "Telugu",
  "Bengali",
  "Marathi",
  "Gujarati",
  "Kannada",
  "Malayalam",
  "Punjabi",
];

const SCHEME_CATEGORY_LABELS = CATEGORIES.filter(
  (c) => c.label !== "All Schemes"
);

const EMPTY_PROFILE = {
  name: "",
  email: "",
  age: "",
  gender: "",
  state: "",
  socialCategory: "",
  occupation: "",
  annualIncome: "",
  education: "",
  residenceType: "",
  isBpl: false,
  isMinority: false,
  hasDisability: false,
  disabilityPercentage: "",
  mobile: "",
  language: "English",
  interestedCategories: [],
};

function Profile() {
  usePageTitle("Profile");

  const { token, refreshUser, applySessionUpdate } = useAuth();

  const [form, setForm] = useState(EMPTY_PROFILE);
  const [savedEmail, setSavedEmail] = useState("");
  const [hasPassword, setHasPassword] = useState(true);
  const [emailCurrentPassword, setEmailCurrentPassword] = useState("");
  const [emailGoogleCredential, setEmailGoogleCredential] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [emailOtpError, setEmailOtpError] = useState("");
  const [emailOtpMessage, setEmailOtpMessage] = useState("");
  const [verifyingEmailOtp, setVerifyingEmailOtp] = useState(false);
  const [resendingEmailOtp, setResendingEmailOtp] = useState(false);

  /*
    Fetch the authenticated user's real profile from MongoDB.

    The backend returns:
    fullName, email, state, annualIncome, occupation,
    category and education.
  */
  useEffect(() => {
    async function fetchProfile() {
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        setError("");

        const data = await apiRequest("/users/me", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const profile = data.user;
        setPendingEmail(profile.pendingEmail || "");
        setSavedEmail(profile.email || "");
        setHasPassword(profile.hasPassword !== false);

        setForm({
          name: profile.fullName || "",
          email: profile.email || "",
          age:
            profile.age !== undefined && profile.age !== null
              ? String(profile.age)
              : "",
          gender: profile.gender || "",
          state: profile.state || "",
          socialCategory: profile.category || "",
          occupation: profile.occupation || "",
          annualIncome:
            profile.annualIncome !== undefined &&
            profile.annualIncome !== null
              ? String(profile.annualIncome)
              : "",
          education: profile.education || "",
          residenceType: profile.residenceType || "",
          isBpl: Boolean(profile.isBpl),
          isMinority: Boolean(profile.isMinority),
          hasDisability: Boolean(profile.hasDisability),
          disabilityPercentage:
            profile.disabilityPercentage !== undefined &&
            profile.disabilityPercentage !== null
              ? String(profile.disabilityPercentage)
              : "",
          mobile: profile.mobile || "",
          language: profile.language || "English",
          interestedCategories: profile.interestedCategories || [],
        });
      } catch (error) {
        setError(
          error.message || "Failed to load your profile. Please try again."
        );
      } finally {
        setLoading(false);
      }
    }

    fetchProfile();
  }, [token]);

  function updateField(key, value) {
    setForm((prev) => ({
      ...prev,
      [key]: value,
    }));

    setSavedAt(null);
    setError("");
  }

  function toggleInterestedCategory(label) {
    setForm((prev) => {
      const has = prev.interestedCategories.includes(label);

      return {
        ...prev,
        interestedCategories: has
          ? prev.interestedCategories.filter((c) => c !== label)
          : [...prev.interestedCategories, label],
      };
    });

    setSavedAt(null);
  }

  async function handleSave(e) {
    e.preventDefault();

    if (!token) {
      setError("You must be logged in to update your profile.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSavedAt(null);

      const annualIncome =
        form.annualIncome === ""
          ? undefined
          : Number(form.annualIncome);

      if (
        form.annualIncome !== "" &&
        Number.isNaN(annualIncome)
      ) {
        setError("Annual income must be a valid number.");
        return;
      }

      const age =
        form.age === "" ? undefined : Number(form.age);

      if (form.age !== "" && Number.isNaN(age)) {
        setError("Age must be a valid number.");
        return;
      }

      const disabilityPercentage =
        form.hasDisability && form.disabilityPercentage !== ""
          ? Number(form.disabilityPercentage)
          : undefined;

      if (
        disabilityPercentage !== undefined &&
        (Number.isNaN(disabilityPercentage) ||
          disabilityPercentage < 0 ||
          disabilityPercentage > 100)
      ) {
        setError("Disability percentage must be between 0 and 100.");
        return;
      }

      const isEmailChangeAttempt =
        Boolean(form.email.trim()) &&
        form.email.trim().toLowerCase() !== savedEmail.trim().toLowerCase();

      if (isEmailChangeAttempt) {
        if (hasPassword && !emailCurrentPassword) {
          setError("Please enter your current password to change your email address.");
          return;
        }
        if (!hasPassword && !emailGoogleCredential) {
          setError("Please complete fresh Google Sign-In verification to change your email address.");
          return;
        }
      }

      /*
        Send all fields supported by the backend User model.
      */
      const data = await apiRequest("/users/me", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: form.name.trim(),
          email: form.email.trim(),
          ...(isEmailChangeAttempt && hasPassword
            ? { currentPassword: emailCurrentPassword }
            : {}),
          ...(isEmailChangeAttempt && !hasPassword
            ? { googleCredential: emailGoogleCredential }
            : {}),
          age,
          gender: form.gender || undefined,
          state: form.state || undefined,
          category: form.socialCategory || undefined,
          occupation: form.occupation || undefined,
          annualIncome,
          education: form.education || undefined,
          residenceType: form.residenceType || "",
          isBpl: form.isBpl,
          isMinority: form.isMinority,
          hasDisability: form.hasDisability,
          disabilityPercentage: form.hasDisability
            ? disabilityPercentage ?? null
            : null,
          mobile: form.mobile || undefined,
          language: form.language || undefined,
          interestedCategories: form.interestedCategories,
        }),
      });

      if (data?.requiresEmailChangeOtp) {
        setPendingEmail(data.pendingEmail || "");
        setEmailOtp("");
        setEmailOtpError("");
        setEmailOtpMessage(
          data.message ||
            "Enter the 6-digit verification code sent to your new email address."
        );
        if (data.user?.email) {
          setSavedEmail(data.user.email);
          setForm((prev) => ({ ...prev, email: data.user.email }));
        }
      } else if (data?.user?.email) {
        setSavedEmail(data.user.email);
      }
      setEmailCurrentPassword("");
      setEmailGoogleCredential("");

      await refreshUser();
      setSavedAt(new Date());
    } catch (error) {
      setEmailGoogleCredential("");
      setError(
        error.message || "Failed to save your profile. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    /*
      Re-fetch the saved profile instead of resetting to fake
      hard-coded data.
    */
    if (!token) return;

    async function restoreProfile() {
      try {
        setError("");

        const data = await apiRequest("/users/me", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const profile = data.user;
        setPendingEmail(profile.pendingEmail || "");
        setSavedEmail(profile.email || "");
        setHasPassword(profile.hasPassword !== false);
        setEmailCurrentPassword("");
        setEmailGoogleCredential("");
        setEmailOtp("");
        setEmailOtpError("");
        setEmailOtpMessage("");

        setForm({
          name: profile.fullName || "",
          email: profile.email || "",
          age:
            profile.age !== undefined && profile.age !== null
              ? String(profile.age)
              : "",
          gender: profile.gender || "",
          state: profile.state || "",
          socialCategory: profile.category || "",
          occupation: profile.occupation || "",
          annualIncome:
            profile.annualIncome !== undefined &&
            profile.annualIncome !== null
              ? String(profile.annualIncome)
              : "",
          education: profile.education || "",
          residenceType: profile.residenceType || "",
          isBpl: Boolean(profile.isBpl),
          isMinority: Boolean(profile.isMinority),
          hasDisability: Boolean(profile.hasDisability),
          disabilityPercentage:
            profile.disabilityPercentage !== undefined &&
            profile.disabilityPercentage !== null
              ? String(profile.disabilityPercentage)
              : "",
          mobile: profile.mobile || "",
          language: profile.language || "English",
          interestedCategories: profile.interestedCategories || [],
        });

        setSavedAt(null);
      } catch (error) {
        setError(
          error.message || "Failed to restore your saved profile."
        );
      }
    }

    restoreProfile();
  }

  async function handleVerifyEmailOtp() {
    if (!token || !pendingEmail) return;
    setVerifyingEmailOtp(true);
    setEmailOtpError("");
    setEmailOtpMessage("");
    try {
      const data = await apiRequest("/users/me/email/verify-otp", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ otp: emailOtp.trim() }),
      });
      if (data?.token || data?.user) {
        applySessionUpdate(data.token, data.user);
      }
      setPendingEmail("");
      setEmailOtp("");
      setForm((prev) => ({
        ...prev,
        email: data?.user?.email || data?.email || prev.email,
      }));
      setSavedAt(new Date());
    } catch (err) {
      setEmailOtpError(err.message || "Failed to verify code.");
    } finally {
      setVerifyingEmailOtp(false);
    }
  }

  async function handleResendEmailOtp() {
    if (!token || !pendingEmail) return;
    setResendingEmailOtp(true);
    setEmailOtpError("");
    setEmailOtpMessage("");
    try {
      const data = await apiRequest("/users/me/email/resend-otp", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      setEmailOtpMessage(data?.message || "A new verification code has been sent.");
    } catch (err) {
      setEmailOtpError(err.message || "Could not resend verification code.");
    } finally {
      setResendingEmailOtp(false);
    }
  }

  async function handleCancelPendingEmail() {
    if (!token || !pendingEmail) return;
    setEmailOtpError("");
    setEmailOtpMessage("");
    try {
      const data = await apiRequest("/users/me/email/pending", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setPendingEmail("");
      setEmailOtp("");
      if (data?.user) {
        applySessionUpdate(null, data.user);
      }
    } catch (err) {
      setEmailOtpError(err.message || "Could not cancel pending email change.");
    }
  }

  if (loading) {
    return (
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
        <Container>
          <div className="flex min-h-[400px] items-center justify-center">
            <p className="text-sm text-gray-500 dark:text-[#B5B5B5]">
              Loading your profile…
            </p>
          </div>
        </Container>
      </Section>
    );
  }

  const coreEligibilityFields = [
    { label: "Age", filled: form.age !== "" && form.age !== undefined },
    { label: "Gender", filled: Boolean(form.gender) },
    { label: "State", filled: Boolean(form.state) },
    { label: "Annual Income", filled: form.annualIncome !== "" && form.annualIncome !== undefined },
    { label: "Occupation", filled: Boolean(form.occupation) },
    { label: "Category", filled: Boolean(form.socialCategory) },
    { label: "Education", filled: Boolean(form.education) },
  ];
  const completedCoreCount = coreEligibilityFields.filter((f) => f.filled).length;
  const readinessPercent = Math.round((completedCoreCount / coreEligibilityFields.length) * 100);

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <CircleUserRound className="h-3.5 w-3.5" />
            Your Profile
          </Badge>

          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Profile
          </h1>

          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            Keep your details up to date — they power every eligibility check
            and AI match score.
          </p>
        </div>

        <AccountTabs />

        {/* Eligibility Readiness Summary */}
        <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06] dark:bg-[#0A0A0A]">
          <div className="flex flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-ink dark:text-white">
                <CheckCircle2 className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                Eligibility Profile Readiness
              </span>
              <span className="tabular-mono font-semibold text-brand-700 dark:text-brand-300">
                {completedCoreCount} of {coreEligibilityFields.length} core fields ({readinessPercent}%)
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-brand-600 transition-all duration-300 dark:bg-brand-400"
                style={{ width: `${readinessPercent}%` }}
              />
            </div>
          </div>

          {completedCoreCount === coreEligibilityFields.length && (
            <Button as={Link} to="/eligibility" variant="secondary" size="sm" className="shrink-0">
              Check Eligibility
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mx-auto w-full max-w-3xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="flex flex-col gap-6">
          <FormSection
            title="Personal Information"
            description="How we identify and reach you."
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Input
                label="Full Name"
                name="name"
                value={form.name}
                onChange={(e) => updateField("name", e.target.value)}
              />

              <Input
                label="Email Address"
                name="email"
                type="email"
                value={form.email}
                onChange={(e) => updateField("email", e.target.value)}
                className="sm:col-span-2"
              />

              {form.email.trim() &&
                form.email.trim().toLowerCase() !== savedEmail.trim().toLowerCase() && (
                  <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:col-span-2 dark:border-amber-500/30 dark:bg-amber-950/20">
                    <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                      Security verification required to change your email address
                    </p>
                    {hasPassword ? (
                      <PasswordInput
                        label="Current Password"
                        name="emailCurrentPassword"
                        value={emailCurrentPassword}
                        onChange={(e) => setEmailCurrentPassword(e.target.value)}
                        placeholder="Enter your current password"
                        autoComplete="current-password"
                      />
                    ) : emailGoogleCredential ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-xs font-semibold text-brand-800 dark:border-brand-500/30 dark:bg-brand-600/15 dark:text-brand-300">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          Fresh Google verification complete
                        </span>
                        <button
                          type="button"
                          onClick={() => setEmailGoogleCredential("")}
                          disabled={saving}
                          className="text-brand-700 underline dark:text-brand-300"
                        >
                          Change
                        </button>
                      </div>
                    ) : (
                      <SocialLoginButton
                        provider="google"
                        label="Verify with Google to Change Email"
                        loading={false}
                        disabled={saving}
                        onCredential={(cred) => {
                          setEmailGoogleCredential(cred);
                          setError("");
                        }}
                        onError={(msg) =>
                          setError(
                            msg || "Google verification failed. Please try again."
                          )
                        }
                      />
                    )}
                  </div>
                )}

              {pendingEmail && (
                <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:col-span-2 dark:border-white/10 dark:bg-white/[0.04]">
                  <p className="text-xs font-medium text-ink dark:text-white">
                    Pending email change to <span className="font-semibold">{pendingEmail}</span>. Your current email stays active until verified.
                  </p>
                  {emailOtpMessage && (
                    <p className="text-xs text-brand-700 dark:text-brand-300">
                      {emailOtpMessage}
                    </p>
                  )}
                  {emailOtpError && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {emailOtpError}
                    </p>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      label="6-Digit Verification Code"
                      name="emailChangeOtp"
                      inputMode="numeric"
                      maxLength={6}
                      value={emailOtp}
                      onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="123456"
                      className="sm:max-w-[200px]"
                    />
                    <div className="flex flex-wrap gap-2 sm:mt-5">
                      <Button
                        type="button"
                        size="sm"
                        disabled={verifyingEmailOtp || emailOtp.length !== 6}
                        onClick={handleVerifyEmailOtp}
                      >
                        {verifyingEmailOtp ? "Verifying..." : "Verify New Email"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={resendingEmailOtp}
                        onClick={handleResendEmailOtp}
                      >
                        {resendingEmailOtp ? "Sending..." : "Resend Code"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleCancelPendingEmail}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              <Input
                label="Age"
                name="age"
                type="number"
                inputMode="numeric"
                min="0"
                max="120"
                value={form.age}
                onChange={(e) => updateField("age", e.target.value)}
                placeholder="Your age"
              />

              <Select
                label="Gender"
                name="gender"
                value={form.gender}
                onChange={(e) => updateField("gender", e.target.value)}
                options={[
                  { value: "", label: "Select gender" },
                  "Male",
                  "Female",
                  "Other",
                  "Prefer not to say",
                ]}
              />

              <Input
                label="Mobile Number"
                name="mobile"
                type="tel"
                value={form.mobile}
                onChange={(e) => updateField("mobile", e.target.value)}
                placeholder="Your mobile number"
                className="sm:col-span-2"
              />
            </div>
          </FormSection>

          <FormSection
            title="Profile Details"
            description="Used to calculate your eligibility and AI match scores."
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Select
                label="State"
                name="state"
                value={form.state}
                onChange={(e) => updateField("state", e.target.value)}
                options={[
                  { value: "", label: "Select state" },
                  ...FIELD_BY_KEY.state.options.filter(
                    (o) => o !== "All States"
                  ),
                ]}
              />

              <Select
                label="Category"
                name="socialCategory"
                value={form.socialCategory}
                onChange={(e) =>
                  updateField("socialCategory", e.target.value)
                }
                options={[
                  { value: "", label: "Select category" },
                  ...SOCIAL_CATEGORY_OPTIONS,
                ]}
              />

              <Select
                label="Occupation"
                name="occupation"
                value={form.occupation}
                onChange={(e) =>
                  updateField("occupation", e.target.value)
                }
                options={[
                  { value: "", label: "Select occupation" },
                  ...FIELD_BY_KEY.occupation.options.filter(
                    (o) => o !== "Any Occupation"
                  ),
                ]}
              />

              <Input
                label="Annual Income"
                name="annualIncome"
                type="number"
                inputMode="numeric"
                min="0"
                value={form.annualIncome}
                onChange={(e) =>
                  updateField("annualIncome", e.target.value)
                }
                placeholder="Enter annual income"
              />

              <Select
                label="Education"
                name="education"
                value={form.education}
                onChange={(e) =>
                  updateField("education", e.target.value)
                }
                options={[
                  { value: "", label: "Select education" },
                  ...EDUCATION_OPTIONS,
                ]}
              />

              <Select
                label="Residence Area (Optional)"
                name="residenceType"
                value={form.residenceType}
                onChange={(e) =>
                  updateField("residenceType", e.target.value)
                }
                options={[
                  { value: "", label: "Select residence area" },
                  "Rural",
                  "Urban",
                ]}
              />

              <div className="sm:col-span-2 flex flex-col gap-3 rounded-xl border border-gray-100 bg-gray-50/60 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <span className="text-xs font-medium text-gray-600 dark:text-[#B5B5B5]">
                  Additional Eligibility Attributes (Optional)
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-ink dark:text-white">
                    <input
                      type="checkbox"
                      checked={Boolean(form.isBpl)}
                      onChange={(e) => updateField("isBpl", e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                    BPL Cardholder
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 text-sm text-ink dark:text-white">
                    <input
                      type="checkbox"
                      checked={Boolean(form.isMinority)}
                      onChange={(e) => updateField("isMinority", e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                    Minority Community
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 text-sm text-ink dark:text-white">
                    <input
                      type="checkbox"
                      checked={Boolean(form.hasDisability)}
                      onChange={(e) => updateField("hasDisability", e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                    Person with Disability
                  </label>
                </div>

                {form.hasDisability && (
                  <div className="max-w-xs pt-1">
                    <Input
                      label="Disability Percentage (%)"
                      name="disabilityPercentage"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="100"
                      value={form.disabilityPercentage}
                      onChange={(e) =>
                        updateField("disabilityPercentage", e.target.value)
                      }
                      placeholder="e.g. 40"
                    />
                  </div>
                )}
              </div>
            </div>
          </FormSection>

          <FormSection
            title="Preferences"
            description="Fine-tune the recommendations you see."
          >
            <Select
              label="Preferred Language"
              name="language"
              value={form.language}
              onChange={(e) =>
                updateField("language", e.target.value)
              }
              options={LANGUAGE_OPTIONS}
            />

            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
                Interested Scheme Categories
              </span>

              <div className="flex flex-wrap gap-2.5">
                {SCHEME_CATEGORY_LABELS.map((cat) => (
                  <CategoryChip
                    key={cat.label}
                    label={cat.label}
                    icon={cat.icon}
                    active={form.interestedCategories.includes(
                      cat.label
                    )}
                    onClick={() =>
                      toggleInterestedCategory(cat.label)
                    }
                  />
                ))}
              </div>
            </div>
          </FormSection>

          <div className="flex flex-col-reverse items-center gap-3 sm:flex-row sm:justify-end">
            {savedAt && (
              <span className="flex items-center gap-1.5 text-sm font-medium text-brand-700 dark:text-brand-400">
                <Check
                  className="h-4 w-4"
                  strokeWidth={2}
                />
                Saved
              </span>
            )}

            <Button
              type="button"
              variant="ghost"
              onClick={handleCancel}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>

            <Button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto"
            >
              {saving ? "Saving…" : "Save Changes"}
            </Button>
          </div>
        </form>
      </Container>
    </Section>
  );
}

export default Profile;