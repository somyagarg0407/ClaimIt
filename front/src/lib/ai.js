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

function getFallbackNotice(reason) {
  if (reason === "quota_exhausted") {
    return "Free-tier AI quota is temporarily exhausted. Showing deterministic rule-based explanation.";
  }
  if (reason === "ai_disabled") {
    return "AI explanations are currently disabled. Showing deterministic rule-based explanation.";
  }
  if (
    reason === "not_configured" ||
    reason === "ai_unavailable" ||
    reason === "invalid_ai_output"
  ) {
    return "AI service is currently unavailable. Showing deterministic rule-based explanation.";
  }
  return null;
}

export { COMPATIBILITY_META, getFallbackNotice };
