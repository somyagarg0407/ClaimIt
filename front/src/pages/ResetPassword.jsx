import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  ShieldCheck,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { AuthCard } from "@/components/shared/AuthCard";
import { ClaimItLogo } from "@/components/shared/ClaimItLogo";
import { usePageTitle } from "@/lib/usePageTitle";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

const AUTH_GLASS_CARD_CLASS = `w-full
  border-white/70 bg-white/[0.65] backdrop-blur-xl
  [background-image:linear-gradient(145deg,rgba(255,255,255,0.85)_0%,rgba(255,255,255,0.40)_100%)]
  [box-shadow:0_8px_32px_rgba(23,100,95,0.08),0_1px_0_rgba(255,255,255,0.9)_inset,0_-1px_0_rgba(0,0,0,0.04)_inset]
  dark:border-white/[0.08] dark:bg-white/[0.05] dark:backdrop-blur-xl
  dark:[background-image:linear-gradient(145deg,rgba(255,255,255,0.07)_0%,rgba(255,255,255,0.02)_100%)]
  dark:[box-shadow:0_8px_40px_rgba(0,0,0,0.40),0_1px_0_rgba(255,255,255,0.07)_inset]`;

function evaluatePasswordRules(password, confirmPassword) {
  return {
    minLength: password.length >= 8,
    hasLetter: /[A-Za-z]/.test(password),
    hasNumber: /\d/.test(password),
    matches: Boolean(password) && password === confirmPassword,
  };
}

function ResetPassword() {
  usePageTitle("Reset Password");
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const rules = useMemo(
    () => evaluatePasswordRules(password, confirmPassword),
    [password, confirmPassword]
  );

  const missingOrMalformedToken = !token || token.length < 16;

  function validate() {
    const next = {};

    if (!password) {
      next.password = "Enter a new password.";
    } else if (!rules.minLength || !rules.hasLetter || !rules.hasNumber) {
      next.password =
        "Use at least 8 characters with at least one letter and one number.";
    }

    if (!confirmPassword) {
      next.confirmPassword = "Confirm your new password.";
    } else if (confirmPassword !== password) {
      next.confirmPassword = "Passwords do not match.";
    }

    return next;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading || resetDone || missingOrMalformedToken) return;

    const next = validate();
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    try {
      setLoading(true);
      const data = await apiRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          token,
          password,
          confirmPassword,
        }),
      });

      setResetDone(true);
      setSuccessMessage(
        data?.message ||
          "Your password has been updated successfully. You can now sign in with your new password."
      );
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setErrors({
        general:
          err?.message ||
          "This reset link is invalid, expired, or has already been used.",
        tokenIssue:
          err?.code === "EXPIRED_RESET_TOKEN" || err?.code === "INVALID_RESET_TOKEN",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Section className="relative flex min-h-[calc(100vh-72px)] items-center overflow-hidden pt-10 pb-20 lg:pt-14 lg:pb-24">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(23,100,95,0.15)_0%,transparent_65%),linear-gradient(175deg,#e4efec_0%,#efe9e1_45%,#F3EEE8_100%)] dark:bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(58,166,157,0.14)_0%,transparent_65%),linear-gradient(175deg,#060d0c_0%,#080e0d_40%,#0A0A0A_100%)]" />
      <div className="pointer-events-none absolute left-1/2 top-1/3 -z-10 h-[500px] w-[500px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-400/[0.08] blur-[80px] dark:bg-brand-400/[0.06]" />

      <Container>
        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-8">
          <div className="flex flex-col items-center gap-4 text-center">
            <ClaimItLogo variant="icon" h={52} />

            <div className="flex flex-col gap-2">
              <h1 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
                {resetDone ? "Password Updated" : "Create a New Password"}
              </h1>
              <p className="max-w-sm text-[0.9375rem] leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                {resetDone
                  ? "Your account credentials are secure. Use your new password to log in."
                  : "Choose a strong new password for your ClaimIt account."}
              </p>
            </div>
          </div>

          <AuthCard className={AUTH_GLASS_CARD_CLASS}>
            {missingOrMalformedToken ? (
              <div className="flex flex-col items-center gap-5 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                  <AlertTriangle className="h-6 w-6" strokeWidth={2} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                    Invalid or Incomplete Link
                  </h2>
                  <p className="text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                    This password reset link is missing a valid security token. Please request a fresh link.
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2.5">
                  <Button as={Link} to="/forgot-password" size="lg" className="w-full">
                    Request New Reset Link
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button as={Link} to="/login" variant="ghost" className="w-full">
                    Back to Login
                  </Button>
                </div>
              </div>
            ) : resetDone ? (
              <div className="flex flex-col items-center gap-5 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-brand-300">
                  <CheckCircle2 className="h-6 w-6" strokeWidth={2} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                    Password Reset Complete
                  </h2>
                  <p className="text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                    {successMessage}
                  </p>
                </div>
                <Button as={Link} to="/login" size="lg" className="w-full">
                  Go to Login
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
                {errors.general && (
                  <div
                    role="alert"
                    className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
                  >
                    <p>{errors.general}</p>
                    {errors.tokenIssue && (
                      <Link
                        to="/forgot-password"
                        className="w-fit font-semibold text-brand-700 underline hover:text-brand-900 dark:text-brand-300 dark:hover:text-brand-200"
                      >
                        Request a new reset link
                      </Link>
                    )}
                  </div>
                )}

                <PasswordInput
                  label="New Password"
                  name="password"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password || errors.general) {
                      setErrors((prev) => ({ ...prev, password: "", general: "" }));
                    }
                  }}
                  error={errors.password}
                />

                <PasswordInput
                  label="Confirm Password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errors.confirmPassword || errors.general) {
                      setErrors((prev) => ({
                        ...prev,
                        confirmPassword: "",
                        general: "",
                      }));
                    }
                  }}
                  error={errors.confirmPassword}
                />

                <div
                  aria-label="Password requirements"
                  className="rounded-xl border border-[#E5DDD2] bg-[#FAF7F3] px-3.5 py-3 dark:border-white/[0.08] dark:bg-white/[0.04]"
                >
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-[#989898]">
                    Password Strength Guidance
                  </p>
                  <ul className="flex flex-col gap-1.5 text-xs">
                    {[
                      { ok: rules.minLength, label: "At least 8 characters" },
                      { ok: rules.hasLetter, label: "At least one letter (A–Z, a–z)" },
                      { ok: rules.hasNumber, label: "At least one number (0–9)" },
                      { ok: rules.matches, label: "Passwords match" },
                    ].map((item) => (
                      <li
                        key={item.label}
                        className={cn(
                          "flex items-center gap-2 transition-colors",
                          item.ok
                            ? "font-medium text-brand-700 dark:text-brand-300"
                            : "text-gray-500 dark:text-[#989898]"
                        )}
                      >
                        {item.ok ? (
                          <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
                        ) : (
                          <Circle className="h-3.5 w-3.5 shrink-0 opacity-60" strokeWidth={2} />
                        )}
                        <span>{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={loading}
                >
                  {loading ? "Updating Password…" : "Reset Password"}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </Button>

                <div className="flex justify-center pt-1">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 transition-colors hover:text-brand-800 dark:text-brand-400 dark:hover:text-brand-300"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Login
                  </Link>
                </div>
              </form>
            )}
          </AuthCard>

          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-[#8A8A8A]">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" strokeWidth={2} />
            Previously signed-in sessions are automatically signed out after reset.
          </div>
        </div>
      </Container>
    </Section>
  );
}

export default ResetPassword;
