import { CheckCircle2, HelpCircle, Info, XCircle } from "lucide-react";

const COMPATIBILITY_META = {
  Eligible: {
    badgeVariant: "solid",
    badgeClass: "",
    icon: CheckCircle2,
  },
  "Potentially Eligible": {
    badgeVariant: "soft",
    badgeClass: "border-brand-300 dark:border-brand-500/40",
    icon: Info,
  },
  "Not Eligible": {
    badgeVariant: "outline",
    badgeClass: "border-gray-300 text-gray-700 dark:border-white/20 dark:text-gray-300",
    icon: XCircle,
  },
  "Insufficient Information": {
    badgeVariant: "outline",
    badgeClass: "border-gray-300 text-gray-600 dark:border-white/15 dark:text-[#B5B5B5]",
    icon: HelpCircle,
  },
};

function getFallbackNotice(reason, mode = "explanation") {
  const suffix =
    mode === "guidance"
      ? "Showing database-verified deterministic guidance."
      : "Showing deterministic rule-based explanation.";

  if (reason === "quota_exhausted") {
    return `Free-tier AI quota is temporarily exhausted. ${suffix}`;
  }
  if (reason === "auth_failed") {
    return `AI provider authentication failed (check GEMINI_API_KEY configuration). ${suffix}`;
  }
  if (reason === "not_configured") {
    return `AI service is not configured yet (missing GEMINI_API_KEY). ${suffix}`;
  }
  if (reason === "ai_disabled") {
    return `AI features are currently disabled. ${suffix}`;
  }
  if (reason === "paid_model_blocked") {
    return `Configured AI model is not permitted under current tier policy. ${suffix}`;
  }
  if (reason === "model_unavailable") {
    return `Configured AI model was not found or is currently unavailable. ${suffix}`;
  }
  if (reason === "timeout") {
    return `AI model request timed out. ${suffix}`;
  }
  if (reason === "network_error") {
    return `Unable to reach AI provider due to a network error. ${suffix}`;
  }
  if (reason === "invalid_ai_output") {
    return `AI response could not be verified against database rules. ${suffix}`;
  }
  if (reason === "prompt_injection_blocked") {
    return "Request restricted to verified ClaimIt scheme guidance.";
  }
  if (reason === "ai_unavailable" || reason) {
    return `AI model is currently unavailable. ${suffix}`;
  }
  return null;
}

export { COMPATIBILITY_META, getFallbackNotice };
