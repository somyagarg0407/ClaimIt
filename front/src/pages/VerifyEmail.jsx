import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Mail } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

function VerifyEmail() {
  usePageTitle("Verify Email");
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get("token");
  const { isAuthenticated, refreshUser } = useAuth();

  const [status, setStatus] = useState("verifying"); // verifying | success | error
  const [message, setMessage] = useState("Verifying your email address...");
  const handledTokenRef = useRef(null);

  useEffect(() => {
    if (!tokenParam) {
      setStatus("error");
      setMessage("Verification token is missing from the link.");
      return;
    }

    if (handledTokenRef.current === tokenParam) {
      return;
    }
    handledTokenRef.current = tokenParam;

    apiRequest("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token: tokenParam }),
    })
      .then(async (data) => {
        setStatus("success");
        setMessage(data.message || "Email verified successfully.");
        if (isAuthenticated) {
          await refreshUser();
        }
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err.message || "Verification link is invalid or expired.");
      });
  }, [tokenParam, isAuthenticated, refreshUser]);

  return (
    <Section className="pt-16 pb-28">
      <Container className="flex justify-center">
        <Card className="flex w-full max-w-md flex-col items-center gap-5 p-8 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
            {status === "verifying" && <Mail className="h-6 w-6" />}
            {status === "success" && <CheckCircle2 className="h-6 w-6" />}
            {status === "error" && <AlertTriangle className="h-6 w-6" />}
          </div>

          <div className="flex flex-col gap-2">
            <h1 className="font-display text-2xl font-bold text-ink dark:text-white">
              {status === "verifying"
                ? "Verifying Email"
                : status === "success"
                ? "Email Verified"
                : "Verification Failed"}
            </h1>
            <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
              {message}
            </p>
          </div>

          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:justify-center">
            {isAuthenticated ? (
              <>
                <Button as={Link} to="/settings">
                  Go to Settings
                </Button>
                <Button as={Link} to="/my-claims" variant="secondary">
                  My Claims
                </Button>
              </>
            ) : (
              <Button as={Link} to="/login">
                Log In to ClaimIt
              </Button>
            )}
          </div>
        </Card>
      </Container>
    </Section>
  );
}

export default VerifyEmail;
