import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  getGoogleClientId,
  getGoogleOriginContextWarning,
  loadGoogleIdentityScript,
} from "@/lib/googleAuth";
import { cn } from "@/lib/utils";

/**
 * Google's mark is reproduced here in its real brand colors (rather than
 * forced into ClaimIt's blue palette) because a recolored, unrecognizable
 * Google logo would undermine the exact trust this page is meant to build.
 * ClaimIt's own UI chrome stays strictly on-palette everywhere else.
 */
function GoogleMark(props) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" {...props}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.28 1.48-1.13 2.73-2.4 3.58v2.98h3.88c2.27-2.09 3.54-5.17 3.54-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.92l-3.88-2.98c-1.08.72-2.45 1.15-4.05 1.15-3.11 0-5.75-2.1-6.69-4.93H1.3v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.31 14.32c-.24-.72-.38-1.49-.38-2.32s.14-1.6.38-2.32V6.59H1.3A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.3 5.41l4.01-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.3 6.59l4.01 3.09c.94-2.83 3.58-4.93 6.69-4.93z"
      />
    </svg>
  );
}

const PROVIDER_MARKS = {
  google: GoogleMark,
};

function SocialLoginButton({
  provider = "google",
  label,
  size = "lg",
  onCredential,
  onError,
  loading = false,
  disabled = false,
  className,
  ...props
}) {
  const Mark = PROVIDER_MARKS[provider];
  const providerLabel =
    label ?? `Continue with ${provider.charAt(0).toUpperCase()}${provider.slice(1)}`;

  const clientId = provider === "google" ? getGoogleClientId() : "";
  const wrapperRef = useRef(null);
  const gisHostRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);

  const [gisReady, setGisReady] = useState(false);
  const [gisLoadError, setGisLoadError] = useState("");
  const contextWarning =
    provider === "google" ? getGoogleOriginContextWarning() : null;

  useEffect(() => {
    onCredentialRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (provider !== "google" || !clientId) {
      setGisReady(false);
      return undefined;
    }

    let cancelled = false;
    let resizeObserver;

    function renderGoogleButton(google) {
      const host = gisHostRef.current;
      const wrapper = wrapperRef.current;
      if (!host || !wrapper) return;

      const measuredWidth = Math.floor(wrapper.getBoundingClientRect().width || 360);
      const buttonWidth = Math.min(400, Math.max(200, measuredWidth));

      host.innerHTML = "";
      google.accounts.id.renderButton(host, {
        type: "standard",
        theme: "outline",
        size: "large",
        shape: "rectangular",
        width: buttonWidth,
        text: label?.toLowerCase().includes("sign up") ? "signup_with" : "continue_with",
      });
    }

    loadGoogleIdentityScript()
      .then((google) => {
        if (cancelled) return;

        google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) {
              onCredentialRef.current?.(response.credential);
            } else {
              onErrorRef.current?.(
                "Google Sign-In did not return a valid credential. Please try again."
              );
            }
          },
          error_callback: (err) => {
            if (err?.type === "popup_failed_to_open") {
              onErrorRef.current?.(
                "Google Sign-In popup was blocked by your browser. Allow popups or sign in with email and password."
              );
            } else if (err?.type === "popup_closed") {
              onErrorRef.current?.(
                "Google Sign-In window was closed before completing sign-in."
              );
            } else {
              onErrorRef.current?.(
                "Google Sign-In could not complete on this origin. Check authorized origins or sign in with email."
              );
            }
          },
          ux_mode: "popup",
          cancel_on_tap_outside: true,
        });

        renderGoogleButton(google);
        setGisLoadError("");
        setGisReady(true);

        if (typeof ResizeObserver !== "undefined" && wrapperRef.current) {
          resizeObserver = new ResizeObserver(() => {
            if (!cancelled && window.google?.accounts?.id) {
              renderGoogleButton(window.google);
            }
          });
          resizeObserver.observe(wrapperRef.current);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setGisReady(false);
        setGisLoadError(
          err?.message ||
            "Could not load Google Sign-In. Please check your connection and try again."
        );
      });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
    };
  }, [provider, clientId, label]);

  function handleFallbackClick() {
    if (disabled || loading) return;

    if (provider === "google" && !clientId) {
      onErrorRef.current?.(
        "Google Sign-In is not configured. Missing VITE_GOOGLE_CLIENT_ID."
      );
      return;
    }

    if (contextWarning) {
      onErrorRef.current?.(contextWarning);
      return;
    }

    if (gisLoadError) {
      onErrorRef.current?.(gisLoadError);
      return;
    }

    onErrorRef.current?.("Google Sign-In is still initializing. Please try again.");
  }

  const isBlocked = disabled || loading;

  return (
    <div ref={wrapperRef} className={cn("relative w-full", className)}>
      <Button
        type="button"
        variant="outline"
        size={size}
        disabled={isBlocked}
        onClick={handleFallbackClick}
        className="w-full"
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          Mark && <Mark />
        )}
        {loading ? "Signing in with Google…" : providerLabel}
      </Button>

      {/* Official Google Identity Services button overlay for reliable ID-token popup */}
      {provider === "google" && clientId && !contextWarning && (
        <div
          ref={gisHostRef}
          aria-hidden={isBlocked || !gisReady}
          className={cn(
            "absolute inset-0 z-10 flex items-center justify-center overflow-hidden rounded-xl opacity-[0.001]",
            isBlocked || !gisReady ? "pointer-events-none" : "pointer-events-auto"
          )}
        />
      )}

      {/* Clear inline note only when accessed via HTTP LAN IP or blocked WebView */}
      {contextWarning && (
        <p className="mt-2 text-center text-xs leading-relaxed text-amber-700 dark:text-amber-300">
          {contextWarning}
        </p>
      )}
    </div>
  );
}

export { SocialLoginButton };
