import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { AuthCard } from "@/components/shared/AuthCard";
import { AuthDivider } from "@/components/shared/AuthDivider";
import { SocialLoginButton } from "@/components/shared/SocialLoginButton";
import { ClaimItLogo } from "@/components/shared/ClaimItLogo";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Register() {
  usePageTitle("Register");

  const navigate = useNavigate();
  const { register, registerWithGoogle } = useAuth();
  const toast = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState({});
  const [cooldownEmail, setCooldownEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const googleInFlightRef = useRef(false);

  function validate() {
    const next = {};

    if (!name.trim()) {
      next.name = "Enter your full name.";
    }

    if (!email.trim()) {
      next.email = "Enter your email address.";
    } else if (!EMAIL_PATTERN.test(email)) {
      next.email = "Enter a valid email address.";
    }

    if (!password) {
      next.password = "Create a password.";
    } else if (password.length < 8) {
      next.password = "Use at least 8 characters.";
    }

    if (!confirmPassword) {
      next.confirmPassword = "Confirm your password.";
    } else if (confirmPassword !== password) {
      next.confirmPassword = "Passwords don't match.";
    }

    if (!agreed) {
      next.agreed = "You must agree to continue.";
    }

    return next;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading || googleInFlightRef.current) return;

    const next = validate();
    setErrors(next);

    if (Object.keys(next).length > 0) {
      return;
    }

    try {
      setLoading(true);
      setCooldownEmail("");

      const data = await register(name.trim(), email.trim(), password);

      if (data?.requiresOtpVerification) {
        toast.info(
          "Verification code sent",
          "Enter the 6-digit OTP sent to your email."
        );
        navigate(
          `/verify-otp?email=${encodeURIComponent(data.email || email.trim().toLowerCase())}`,
          {
            state: {
              email: data.email || email.trim().toLowerCase(),
              cooldownSeconds: data.cooldownSeconds || 60,
              expiresInSeconds: data.expiresInSeconds || 600,
            },
          }
        );
        return;
      }

      navigate("/login");
    } catch (error) {
      if (error.data?.code === "OTP_COOLDOWN") {
        setCooldownEmail(error.data?.email || email.trim().toLowerCase());
      }
      setErrors({
        general:
          error.message || "Unable to create your account. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleCredential(credential) {
    if (googleInFlightRef.current || loading) return;
    googleInFlightRef.current = true;
    setGoogleLoading(true);
    setErrors({});

    try {
      const data = await registerWithGoogle(credential);
      toast.success(
        data?.isNewUser
          ? "Account created with Google"
          : "Signed in with Google"
      );
      navigate("/", { replace: true });
    } catch (error) {
      setErrors({
        general:
          error.message || "Google authentication failed. Please try again.",
      });
    } finally {
      googleInFlightRef.current = false;
      setGoogleLoading(false);
    }
  }

  function handleGoogleError(message) {
    setErrors({
      general: message || "Unable to complete Google Sign-In.",
    });
  }

  const isBusy = loading || googleLoading;

  return (
    <Section className="relative flex min-h-[calc(100dvh-78px)] items-center overflow-x-hidden py-2 sm:py-2.5 lg:py-2.5 2xl:py-5">
      {/* Liquid glass background */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(23,100,95,0.15)_0%,transparent_65%),linear-gradient(175deg,#e4efec_0%,#efe9e1_45%,#F3EEE8_100%)] dark:bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(58,166,157,0.14)_0%,transparent_65%),linear-gradient(175deg,#060d0c_0%,#080e0d_40%,#0A0A0A_100%)]" />

      {/* Soft orb glow behind the card */}
      <div className="pointer-events-none absolute left-1/2 top-1/3 -z-10 h-[500px] w-[500px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-400/[0.08] blur-[80px] dark:bg-brand-400/[0.06]" />

      <Container>
        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2 2xl:gap-3.5">
          <div className="flex flex-col items-center gap-1 text-center">
            {/* Official ClaimIt icon */}
            <ClaimItLogo variant="icon" h={28} />

            <div className="flex flex-col gap-0.5">
              <h1 className="text-balance font-display text-[1.375rem] font-bold leading-tight tracking-tight text-ink dark:text-white sm:text-2xl 2xl:text-[1.75rem]">
                Create Your Account
              </h1>

              <p className="max-w-md text-xs leading-snug text-gray-500 dark:text-[#B5B5B5] sm:text-[0.8125rem]">
                Join ClaimIt to discover, save, and track the benefits you&apos;re eligible for.
              </p>
            </div>
          </div>

          <AuthCard
            className="w-full gap-2 px-5 py-3.5 sm:px-6 sm:py-4 2xl:gap-3 2xl:p-6
            border-white/70 bg-white/[0.60] backdrop-blur-xl
            [background-image:linear-gradient(145deg,rgba(255,255,255,0.80)_0%,rgba(255,255,255,0.35)_100%)]
            [box-shadow:0_8px_32px_rgba(23,100,95,0.08),0_1px_0_rgba(255,255,255,0.9)_inset,0_-1px_0_rgba(0,0,0,0.04)_inset]
            dark:border-white/[0.08] dark:bg-white/[0.05] dark:backdrop-blur-xl
            dark:[background-image:linear-gradient(145deg,rgba(255,255,255,0.07)_0%,rgba(255,255,255,0.02)_100%)]
            dark:[box-shadow:0_8px_40px_rgba(0,0,0,0.40),0_1px_0_rgba(255,255,255,0.07)_inset]"
          >
            <form
              onSubmit={handleSubmit}
              noValidate
              className="flex flex-col gap-2 2xl:gap-3"
            >
              {errors.general && (
                <div
                  role="alert"
                  className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400"
                >
                  <p>{errors.general}</p>
                  {cooldownEmail && (
                    <Link
                      to={`/verify-otp?email=${encodeURIComponent(cooldownEmail)}`}
                      className="text-xs font-semibold text-brand-700 underline dark:text-brand-400"
                    >
                      Enter your existing 6-digit OTP code →
                    </Link>
                  )}
                </div>
              )}

              <Input
                label="Full Name"
                name="name"
                autoComplete="name"
                placeholder="Aarav Sharma"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((prev) => ({
                    ...prev,
                    name: undefined,
                    general: undefined,
                  }));
                }}
                error={errors.name}
                className="h-10"
              />

              <Input
                label="Email Address"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErrors((prev) => ({
                    ...prev,
                    email: undefined,
                    general: undefined,
                  }));
                }}
                error={errors.email}
                className="h-10"
              />

              <PasswordInput
                label="Password"
                name="password"
                autoComplete="new-password"
                placeholder="Min. 8 chars (A-Z & 0-9)"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrors((prev) => ({
                    ...prev,
                    password: undefined,
                    general: undefined,
                  }));
                }}
                error={errors.password}
                className="h-10"
              />

              <PasswordInput
                label="Confirm Password"
                name="confirmPassword"
                autoComplete="new-password"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setErrors((prev) => ({
                    ...prev,
                    confirmPassword: undefined,
                    general: undefined,
                  }));
                }}
                error={errors.confirmPassword}
                className="h-10"
              />

              <div className="flex flex-col gap-1 pt-0.5">
                <label className="flex items-start gap-2 text-xs text-gray-600 sm:items-center sm:text-[0.8125rem] dark:text-[#B5B5B5]">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => {
                      setAgreed(e.target.checked);
                      setErrors((prev) => ({
                        ...prev,
                        agreed: undefined,
                        general: undefined,
                      }));
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 accent-brand-800 sm:mt-0"
                  />

                  <span>
                    I agree to the{" "}
                    <Link
                      to="/terms"
                      className="font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400"
                    >
                      Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link
                      to="/privacy"
                      className="font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400"
                    >
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>

                {errors.agreed && (
                  <span className="flex items-center gap-1 pl-6 text-xs font-medium text-ink dark:text-red-400">
                    {errors.agreed}
                  </span>
                )}
              </div>

              <Button
                type="submit"
                size="default"
                className="w-full"
                disabled={isBusy}
              >
                {loading ? "Creating account…" : "Create Account"}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </Button>
            </form>

            <AuthDivider label="OR" />

            <SocialLoginButton
              provider="google"
              label="Sign up with Google"
              size="default"
              loading={googleLoading}
              disabled={isBusy}
              onCredential={handleGoogleCredential}
              onError={handleGoogleError}
            />

            <p className="text-center text-xs text-gray-500 sm:text-sm dark:text-[#B5B5B5]">
              Already have an account?{" "}
              <Link
                to="/login"
                className="font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-400 dark:hover:text-brand-300"
              >
                Log in
              </Link>
            </p>
          </AuthCard>

          <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-[#8A8A8A]">
            <ShieldCheck
              className="h-3.5 w-3.5 text-brand-500"
              strokeWidth={2}
            />
            Your information is encrypted and securely stored.
          </div>
        </div>
      </Container>
    </Section>
  );
}

export default Register;