import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AuthCard } from "@/components/shared/AuthCard";
import { ClaimItLogo } from "@/components/shared/ClaimItLogo";
import { usePageTitle } from "@/lib/usePageTitle";
import { apiRequest } from "@/lib/api";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AUTH_GLASS_CARD_CLASS = `w-full
  border-white/70 bg-white/[0.65] backdrop-blur-xl
  [background-image:linear-gradient(145deg,rgba(255,255,255,0.85)_0%,rgba(255,255,255,0.40)_100%)]
  [box-shadow:0_8px_32px_rgba(23,100,95,0.08),0_1px_0_rgba(255,255,255,0.9)_inset,0_-1px_0_rgba(0,0,0,0.04)_inset]
  dark:border-white/[0.08] dark:bg-white/[0.05] dark:backdrop-blur-xl
  dark:[background-image:linear-gradient(145deg,rgba(255,255,255,0.07)_0%,rgba(255,255,255,0.02)_100%)]
  dark:[box-shadow:0_8px_40px_rgba(0,0,0,0.40),0_1px_0_rgba(255,255,255,0.07)_inset]`;

function ForgotPassword() {
  usePageTitle("Forgot Password");

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [loading, setLoading] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState("");

  function validateEmail(value) {
    const trimmed = value.trim();
    if (!trimmed) {
      return "Enter your email address.";
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      return "Enter a valid email address.";
    }
    return "";
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;

    const validationError = validateEmail(email);
    setEmailError(validationError);
    setGeneralError("");
    if (validationError) return;

    try {
      setLoading(true);
      const data = await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });

      setSubmittedMessage(
        data?.message ||
          "If an account with that email exists, we have sent a password reset link. Please check your inbox and spam folder."
      );
    } catch (err) {
      setGeneralError(
        err?.message || "Unable to send reset link right now. Please try again."
      );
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
                Forgot Password?
              </h1>
              <p className="max-w-sm text-[0.9375rem] leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                Enter the email address associated with your account and we&apos;ll send a link to reset your password.
              </p>
            </div>
          </div>

          <AuthCard className={AUTH_GLASS_CARD_CLASS}>
            {submittedMessage ? (
              <div className="flex flex-col items-center gap-5 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-brand-300">
                  <CheckCircle2 className="h-6 w-6" strokeWidth={2} />
                </div>

                <div className="flex flex-col gap-1.5">
                  <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                    Check Your Email
                  </h2>
                  <p className="text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                    {submittedMessage}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-[#8A8A8A]">
                    For security, the link expires after 15 minutes and can only be used once.
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2.5 pt-1">
                  <Button as={Link} to="/login" size="lg" className="w-full">
                    Back to Login
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setSubmittedMessage("");
                      setGeneralError("");
                    }}
                    className="w-full"
                  >
                    Try a different email
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
                {generalError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
                  >
                    {generalError}
                  </p>
                )}

                <Input
                  label="Email Address"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError("");
                    if (generalError) setGeneralError("");
                  }}
                  error={emailError}
                />

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={loading}
                >
                  {loading ? "Sending Reset Link…" : "Send Reset Link"}
                  {!loading && <Mail className="h-4 w-4" />}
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
            Reset links are single-use and expire automatically.
          </div>
        </div>
      </Container>
    </Section>
  );
}

export default ForgotPassword;
