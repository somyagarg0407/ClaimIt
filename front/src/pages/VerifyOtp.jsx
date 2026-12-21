import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, MailCheck, RefreshCw, ShieldCheck } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AuthCard } from "@/components/shared/AuthCard";
import { ClaimItLogo } from "@/components/shared/ClaimItLogo";
import { usePageTitle } from "@/lib/usePageTitle";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";

const OTP_LENGTH = 6;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function VerifyOtp() {
  usePageTitle("Verify Email OTP");

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const initialEmail =
    location.state?.email || searchParams.get("email") || "";
  const initialCooldown = Number(location.state?.cooldownSeconds || 0);

  const [email, setEmail] = useState(initialEmail);
  const [editingEmail, setEditingEmail] = useState(!initialEmail);
  const [digits, setDigits] = useState(() => Array(OTP_LENGTH).fill(""));
  const [cooldown, setCooldown] = useState(initialEmail ? initialCooldown : 0);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  const inputRefs = useRef([]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!verified && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
  }, [verified]);

  function focusIndex(idx) {
    const el = inputRefs.current[idx];
    if (el && typeof el.focus === "function") {
      el.focus();
      el.select?.();
    }
  }

  function handleDigitChange(index, rawValue) {
    setError("");
    const cleaned = String(rawValue || "").replace(/\D/g, "");

    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      applyPastedCode(cleaned, index);
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < OTP_LENGTH - 1) {
      focusIndex(index + 1);
    }
  }

  function handleKeyDown(index, e) {
    if (e.key === "Backspace") {
      if (digits[index]) {
        setDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
      } else if (index > 0) {
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        focusIndex(index - 1);
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      focusIndex(index - 1);
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      focusIndex(index + 1);
    }
  }

  function applyPastedCode(rawText, startIndex = 0) {
    const numeric = String(rawText || "").replace(/\D/g, "");
    if (!numeric) return;

    const chars = numeric.slice(0, OTP_LENGTH).split("");
    setDigits((prev) => {
      const next = [...prev];
      const offset = chars.length === OTP_LENGTH ? 0 : startIndex;
      for (let i = 0; i < chars.length && offset + i < OTP_LENGTH; i += 1) {
        next[offset + i] = chars[i];
      }
      return next;
    });

    const targetIdx = Math.min(
      OTP_LENGTH - 1,
      (chars.length === OTP_LENGTH ? 0 : startIndex) + chars.length
    );
    focusIndex(targetIdx);
  }

  function handlePaste(index, e) {
    const text = e.clipboardData?.getData("text") || "";
    if (!text) return;
    e.preventDefault();
    setError("");
    applyPastedCode(text, index);
  }

  async function handleVerify(e) {
    e.preventDefault();
    if (loading || resending || verified) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setError("Enter the valid email address you used to register.");
      return;
    }

    const otp = digits.join("");
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter all 6 digits of your verification code.");
      return;
    }

    setLoading(true);
    setError("");
    setInfoMsg("");

    try {
      const data = await apiRequest("/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({ email: cleanEmail, otp }),
      });

      setVerified(true);
      toast.success("Email verified!", "You can now log in to your ClaimIt account.");
      window.setTimeout(() => {
        navigate("/login", {
          replace: true,
          state: {
            verifiedEmail: cleanEmail,
            verifiedMessage:
              data.message || "Email verified successfully. Sign in to continue.",
          },
        });
      }, 900);
    } catch (err) {
      setError(
        err.message || "Verification failed. Check your code and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resending || loading || cooldown > 0) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setError("Enter a valid email address first to resend your code.");
      return;
    }

    setResending(true);
    setError("");
    setInfoMsg("");

    try {
      const data = await apiRequest("/auth/resend-otp", {
        method: "POST",
        body: JSON.stringify({ email: cleanEmail }),
      });

      setDigits(Array(OTP_LENGTH).fill(""));
      setCooldown(Number(data.cooldownSeconds || 60));
      setInfoMsg(
        data.message || "A new 6-digit verification code has been sent to your email."
      );
      toast.info("Verification code sent", "Check your inbox and spam folder.");
      focusIndex(0);
    } catch (err) {
      if (err.data?.retryAfterSeconds) {
        setCooldown(Number(err.data.retryAfterSeconds));
      }
      setError(err.message || "Could not resend verification code.");
    } finally {
      setResending(false);
    }
  }

  return (
    <Section className="relative overflow-hidden pt-10 pb-20 lg:pt-14 lg:pb-24">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(23,100,95,0.15)_0%,transparent_65%),linear-gradient(175deg,#e4efec_0%,#efe9e1_45%,#F3EEE8_100%)] dark:bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(58,166,157,0.14)_0%,transparent_65%),linear-gradient(175deg,#060d0c_0%,#080e0d_40%,#0A0A0A_100%)]" />

      <Container>
        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-8">
          <div className="flex flex-col items-center gap-4 text-center">
            <ClaimItLogo variant="icon" h={52} />

            <div className="flex flex-col gap-2">
              <h1 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
                {verified ? "Email Verified" : "Verify Your Email"}
              </h1>
              <p className="max-w-sm text-[0.9375rem] leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                {verified
                  ? "Your email ownership has been confirmed. Redirecting you to login..."
                  : "Enter the 6-digit verification code sent to your email address. The code expires in 10 minutes."}
              </p>
            </div>
          </div>

          <AuthCard className="w-full">
            {verified ? (
              <div className="flex flex-col items-center gap-4 py-4 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <p className="text-sm text-gray-600 dark:text-[#B5B5B5]">
                  <span className="font-semibold text-ink dark:text-white">{email}</span> is now verified.
                </p>
                <Button as={Link} to="/login" state={{ verifiedEmail: email }} className="w-full">
                  Continue to Login
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <form onSubmit={handleVerify} noValidate className="flex flex-col gap-5">
                {error && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400"
                  >
                    {error}
                  </p>
                )}

                {infoMsg && (
                  <p
                    role="status"
                    className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:border-brand-600/30 dark:bg-brand-600/15 dark:text-brand-300"
                  >
                    {infoMsg}
                  </p>
                )}

                {editingEmail ? (
                  <Input
                    label="Email Address"
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError("");
                    }}
                  />
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-gray-200/80 bg-gray-50/80 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <MailCheck className="h-4 w-4 shrink-0 text-brand-700 dark:text-brand-400" />
                      <span className="truncate text-sm font-medium text-ink dark:text-white">
                        {email}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingEmail(true)}
                      className="shrink-0 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400"
                    >
                      Edit
                    </button>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <span className="text-sm font-medium text-gray-700 dark:text-[#D4D4D4]">
                    6-Digit Verification Code
                  </span>
                  <div
                    role="group"
                    aria-label="6-digit OTP verification code"
                    className="grid grid-cols-6 gap-2 sm:gap-2.5"
                  >
                    {digits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          inputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={index === 0 ? OTP_LENGTH : 1}
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
                        value={digit}
                        onChange={(e) => handleDigitChange(index, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(index, e)}
                        onPaste={(e) => handlePaste(index, e)}
                        disabled={loading}
                        className="h-12 w-full rounded-xl border border-gray-200 bg-white text-center font-mono text-lg font-bold text-ink shadow-xs transition-colors focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:opacity-60 sm:h-13 sm:text-xl dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-brand-400 dark:focus:ring-brand-400/25"
                      />
                    ))}
                  </div>
                  <span className="text-xs text-gray-400 dark:text-[#8A8A8A]">
                    Tip: You can paste all 6 digits directly from your email.
                  </span>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={loading || resending}
                >
                  {loading ? "Verifying..." : "Verify Email & Continue"}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </Button>

                <div className="flex flex-col items-center justify-between gap-2 border-t border-gray-100 pt-4 text-xs sm:flex-row dark:border-white/[0.06]">
                  <span className="text-gray-500 dark:text-[#8A8A8A]">
                    Didn&apos;t receive the code?
                  </span>
                  <button
                    type="button"
                    disabled={resending || loading || cooldown > 0}
                    onClick={handleResend}
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-700 transition-colors hover:text-brand-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-brand-400 dark:hover:text-brand-300"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
                    {resending
                      ? "Sending code..."
                      : cooldown > 0
                      ? `Resend in ${cooldown}s`
                      : "Resend OTP"}
                  </button>
                </div>
              </form>
            )}

            <p className="text-center text-sm text-gray-500 dark:text-[#B5B5B5]">
              Already verified?{" "}
              <Link
                to="/login"
                className="font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-400 dark:hover:text-brand-300"
              >
                Log in
              </Link>
            </p>
          </AuthCard>

          <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-[#8A8A8A]">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-500" strokeWidth={2} />
            One-time code expires after 10 minutes and cannot be reused.
          </div>
        </div>
      </Container>
    </Section>
  );
}

export default VerifyOtp;
