import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { resolveProtectedRouteState } from "@/lib/authHelpers";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

function ProtectedRoute() {
  const {
    isAuthenticated,
    loading,
    token,
    authError,
    retrySessionRestore,
    logout,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const routeState = resolveProtectedRouteState({
    isAuthenticated,
    loading,
    hasToken: Boolean(token),
    authError,
  });

  if (routeState === "loading") {
    return (
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
        <Container className="flex min-h-[45vh] items-center justify-center">
          <Card className="flex w-full max-w-md flex-col items-center gap-4 p-10 text-center">
            <div className="h-10 w-10 animate-pulse rounded-full bg-brand-100 dark:bg-brand-600/20" />
            <p className="text-sm font-medium text-gray-500 dark:text-[#B5B5B5]">
              Restoring your session…
            </p>
          </Card>
        </Container>
      </Section>
    );
  }

  if (routeState === "error") {
    return (
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
        <Container className="flex min-h-[45vh] items-center justify-center">
          <Card className="flex w-full max-w-md flex-col items-center gap-5 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="font-display text-lg font-semibold text-ink dark:text-white">
                Connection Issue
              </h2>
              <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                {authError}
              </p>
            </div>
            <div className="flex w-full flex-col gap-2.5 sm:flex-row">
              <Button
                type="button"
                className="flex-1"
                onClick={retrySessionRestore}
              >
                <RotateCcw className="h-4 w-4" />
                Retry
              </Button>
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => {
                  logout();
                  navigate("/login", {
                    replace: true,
                    state: { from: location },
                  });
                }}
              >
                Sign In Again
              </Button>
            </div>
          </Card>
        </Container>
      </Section>
    );
  }

  if (routeState === "redirect") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location }}
      />
    );
  }

  return <Outlet />;
}

export { ProtectedRoute };
