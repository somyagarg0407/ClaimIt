import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  Info,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ProgressSteps } from "@/components/ui/ProgressSteps";
import { TRACKER_STAGES } from "@/lib/claims";

const SAMPLE_DOCS = [
  { name: "Aadhaar Card", status: "Submitted" },
  { name: "Income Certificate", status: "Ready" },
  { name: "Bonafide Student Certificate", status: "Ready" },
  { name: "Previous Year Mark Sheet", status: "Not Prepared" },
];

function TrackingShowcase() {
  return (
    <Section>
      <Container>
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[0.95fr_1.15fr] lg:gap-14">
          {/* Narrative */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-start gap-5"
          >
            <Badge variant="soft">
              <ClipboardList className="h-3.5 w-3.5" />
              My Claims &amp; Application Tracking
            </Badge>

            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
              Stay organized from document prep to final decision
            </h2>

            <p className="text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              Once you decide to apply for a scheme, move it into My Claims.
              Track your checklist, record your portal acknowledgement ID, and
              log progress at every step.
            </p>

            <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50/70 p-4 text-xs leading-relaxed text-gray-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#B5B5B5]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
              <span>
                ClaimIt is a personal application tracker. You always submit and
                verify your application directly on the official government
                portal.
              </span>
            </div>

            <Button as={Link} to="/my-claims" variant="secondary" className="mt-1">
              Open My Claims
              <ArrowRight className="h-4 w-4" />
            </Button>
          </motion.div>

          {/* Tracker Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
          >
            <Card className="overflow-hidden p-0 shadow-card dark:shadow-card-dark">
              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 px-5 py-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                <span className="flex items-center gap-2 text-xs font-semibold text-ink dark:text-white">
                  <ClipboardList className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                  Application Tracker Preview
                </span>
                <span className="tabular-mono text-[11px] text-gray-400 dark:text-[#8A8A8A]">
                  /my-claims
                </span>
              </div>

              <div className="flex flex-col gap-5 p-5 sm:p-6">
                {/* Scheme Title + Status */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h3 className="font-display text-base font-semibold text-ink dark:text-white">
                      National Scholarship Scheme
                    </h3>
                    <span className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-[#8A8A8A]">
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      Ministry of Education
                    </span>
                  </div>
                  <Badge variant="soft" size="sm">
                    <Clock className="h-3 w-3" />
                    Preparing Documents
                  </Badge>
                </div>

                {/* Progress Timeline */}
                <div className="rounded-xl border border-gray-100 bg-gray-50/50 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]">
                  <ProgressSteps steps={TRACKER_STAGES} current={1} />
                </div>

                {/* Document Checklist */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-ink dark:text-white">
                      <FileCheck2 className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                      Document Checklist
                    </span>
                    <span className="tabular-mono font-semibold text-brand-700 dark:text-brand-400">
                      3 of 4 ready
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {SAMPLE_DOCS.map((doc) => (
                      <div
                        key={doc.name}
                        className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 bg-white px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-[#0A0A0A]"
                      >
                        <span className="truncate font-medium text-ink dark:text-white">
                          {doc.name}
                        </span>
                        <Badge
                          variant={
                            doc.status === "Submitted"
                              ? "solid"
                              : doc.status === "Ready"
                              ? "soft"
                              : "outline"
                          }
                          size="sm"
                          className="shrink-0"
                        >
                          {doc.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Next Step */}
                <div className="flex items-start gap-2 rounded-xl bg-brand-25/70 px-3.5 py-2.5 text-xs leading-relaxed text-brand-800 dark:bg-brand-600/10 dark:text-brand-300">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <strong>Next step:</strong> Collect your Previous Year Mark
                    Sheet, then submit directly on scholarships.gov.in and
                    record your reference ID.
                  </span>
                </div>
              </div>
            </Card>
          </motion.div>
        </div>
      </Container>
    </Section>
  );
}

export { TrackingShowcase };
