import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Info,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

const SAMPLE_PROFILE = [
  { label: "Age", value: "21 years" },
  { label: "State", value: "Madhya Pradesh" },
  { label: "Occupation", value: "Student" },
  { label: "Annual Income", value: "₹1,50,000" },
  { label: "Category", value: "OBC" },
  { label: "Education", value: "Undergraduate" },
];

const EVALUATION_RESULTS = [
  {
    scheme: "National Scholarship Scheme",
    outcome: "Eligible",
    icon: CheckCircle2,
    badgeVariant: "solid",
    reason:
      "Age (21), Student occupation, and family income (₹1.5L) satisfy the ₹8,00,000 ceiling.",
  },
  {
    scheme: "Prime Minister's Scholarship Scheme (PMSS)",
    outcome: "Potentially Eligible",
    icon: Info,
    badgeVariant: "soft",
    reason:
      "Undergraduate student criteria match; Ex-Servicemen dependent priority requires official KSB verification.",
  },
  {
    scheme: "PM Kisan Samman Nidhi",
    outcome: "Not Eligible",
    icon: XCircle,
    badgeVariant: "outline",
    reason:
      "Requires Farmer occupation and cultivable landholding records in the applicant family's name.",
  },
];

function EligibilityShowcase() {
  return (
    <Section className="border-t border-ivory-border bg-brand-25/45 dark:border-white/[0.06] dark:bg-brand-600/[0.03]">
      <Container>
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.15fr_0.95fr] lg:gap-14">
          {/* UI Preview */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="order-2 lg:order-1"
          >
            <Card className="overflow-hidden p-0 shadow-card dark:shadow-card-dark">
              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 px-5 py-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                <span className="flex items-center gap-2 text-xs font-semibold text-ink dark:text-white">
                  <ShieldCheck className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                  Rule-Based Eligibility Evaluation
                </span>
                <span className="tabular-mono text-[11px] text-gray-400 dark:text-[#8A8A8A]">
                  /eligibility
                </span>
              </div>

              <div className="flex flex-col gap-5 p-5 sm:p-6">
                {/* Profile Strip */}
                <div className="flex flex-col gap-2.5 rounded-xl border border-gray-100 bg-gray-50/60 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white">
                    <UserCheck className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                    Evaluated Against Saved Profile
                  </span>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {SAMPLE_PROFILE.map((field) => (
                      <div key={field.label} className="flex flex-col">
                        <span className="text-[10px] font-medium uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
                          {field.label}
                        </span>
                        <span className="text-xs font-semibold text-ink dark:text-white">
                          {field.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Outcomes */}
                <div className="flex flex-col gap-3">
                  {EVALUATION_RESULTS.map((item) => {
                    const OutcomeIcon = item.icon;
                    return (
                      <div
                        key={item.scheme}
                        className="flex flex-col gap-2 rounded-xl border border-gray-100 bg-white p-4 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-ink dark:text-white">
                            {item.scheme}
                          </span>
                          <Badge variant={item.badgeVariant} size="sm">
                            <OutcomeIcon className="h-3 w-3" />
                            {item.outcome}
                          </Badge>
                        </div>
                        <p className="text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                          {item.reason}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          </motion.div>

          {/* Narrative */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
            className="order-1 flex flex-col items-start gap-5 lg:order-2"
          >
            <Badge variant="outline">Smart Eligibility Checker</Badge>

            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
              Know why you qualify — before you apply
            </h2>

            <p className="text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              Complete your profile once and check your eligibility across
              active schemes. ClaimIt evaluates deterministic criteria like age,
              income, state, occupation, and category — and clearly flags rules
              that require official document verification.
            </p>

            <ul className="flex flex-col gap-2.5 text-sm text-gray-600 dark:text-[#B5B5B5]">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
                Clear Eligible, Potentially Eligible, and Not Eligible outcomes
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
                Line-by-line explanation of matched and unmatched conditions
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
                No opaque percentages or unsupported match scores
              </li>
            </ul>

            <Button as={Link} to="/eligibility" className="mt-1">
              Check Your Eligibility
              <ArrowRight className="h-4 w-4" />
            </Button>
          </motion.div>
        </div>
      </Container>
    </Section>
  );
}

export { EligibilityShowcase };
