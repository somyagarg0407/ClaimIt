import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { LazyMotion, MotionConfig } from "framer-motion";

const loadMotionFeatures = () =>
  import("@/lib/motionFeatures").then((mod) => mod.default);
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppErrorBoundary } from "@/components/shared/AppErrorBoundary";

import Home from "@/pages/Home";

const Discover = lazy(() => import("@/pages/Discover"));
const HowItWorksPage = lazy(() => import("@/pages/HowItWorksPage"));
const SchemeDetails = lazy(() => import("@/pages/SchemeDetails"));
const Login = lazy(() => import("@/pages/Login"));
const Register = lazy(() => import("@/pages/Register"));
const Eligibility = lazy(() => import("@/pages/Eligibility"));
const MySchemes = lazy(() => import("@/pages/MySchemes"));
const MyClaims = lazy(() => import("@/pages/MyClaims"));
const ClaimTracker = lazy(() => import("@/pages/ClaimTracker"));
const Profile = lazy(() => import("@/pages/Profile"));
const Notifications = lazy(() => import("@/pages/Notifications"));
const Settings = lazy(() => import("@/pages/Settings"));
const VerifyEmail = lazy(() => import("@/pages/VerifyEmail"));
const VerifyOtp = lazy(() => import("@/pages/VerifyOtp"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const AskClaimIt = lazy(() => import("@/pages/AskClaimIt"));
const Help = lazy(() => import("@/pages/Help"));
const About = lazy(() => import("@/pages/About"));
const Contact = lazy(() => import("@/pages/Contact"));
const PrivacyPolicy = lazy(() => import("@/pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("@/pages/TermsOfService"));
const CookiePolicy = lazy(() => import("@/pages/CookiePolicy"));
const NotFound = lazy(() => import("@/pages/NotFound"));

function RouteFallback() {
  return (
    <div className="mx-auto flex min-h-[85vh] w-full max-w-[1200px] items-center justify-center px-6 py-16">
      <div className="flex flex-col items-center gap-3">
        <div className="h-9 w-9 animate-pulse rounded-full bg-brand-100 dark:bg-brand-600/20" />
        <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
          Loading…
        </span>
      </div>
    </div>
  );
}

/**
 * Route map for the app. Home stays eager for fast initial LCP while
 * secondary and authenticated routes are code-split via React.lazy.
 */
function App() {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <ScrollToTop />

        <Navbar />

        <main className="flex-1">
          <AppErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* ==================== PUBLIC ROUTES ==================== */}

              <Route path="/" element={<Home />} />

              <Route path="/discover" element={<Discover />} />

              <Route path="/how-it-works" element={<HowItWorksPage />} />

              <Route path="/schemes/:slug" element={<SchemeDetails />} />

              <Route path="/login" element={<Login />} />

              <Route path="/register" element={<Register />} />

              <Route path="/verify-otp" element={<VerifyOtp />} />

              <Route path="/verify-email" element={<VerifyEmail />} />

              <Route path="/forgot-password" element={<ForgotPassword />} />

              <Route path="/reset-password" element={<ResetPassword />} />

              <Route path="/help" element={<Help />} />

              <Route path="/about" element={<About />} />

              <Route path="/contact" element={<Contact />} />

              <Route path="/privacy" element={<PrivacyPolicy />} />

              <Route path="/terms" element={<TermsOfService />} />

              <Route path="/cookies" element={<CookiePolicy />} />

              {/* ==================== PROTECTED ROUTES ==================== */}

              <Route element={<ProtectedRoute />}>
                <Route path="/eligibility" element={<Eligibility />} />

                <Route path="/my-schemes" element={<MySchemes />} />

                <Route
                  path="/claims"
                  element={<Navigate to="/my-schemes" replace />}
                />

                <Route path="/my-claims" element={<MyClaims />} />

                <Route path="/my-claims/:claimId" element={<ClaimTracker />} />

                <Route path="/profile" element={<Profile />} />

                <Route path="/notifications" element={<Notifications />} />

                <Route path="/settings" element={<Settings />} />

                <Route path="/ask-claimit" element={<AskClaimIt />} />
              </Route>

              {/* ==================== 404 ==================== */}

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          </AppErrorBoundary>
        </main>

        <Footer />
      </div>
      </MotionConfig>
    </LazyMotion>
  );
}

export default App;
