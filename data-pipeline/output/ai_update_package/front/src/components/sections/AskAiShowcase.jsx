import { useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  Scale,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

const TOPICS = [
  {
    id: "eligibility",
    label: "Eligibility",
    userPrompt: "Am I eligible for PM SVANidhi based on my profile?",
    assistantReply:
      "You meet the age requirement (18+) for PM SVANidhi. Because your occupation is currently set to Student rather than Street Vendor, you are marked Not Eligible under the current profile — unless you hold a valid Vending Certificate or Letter of Recommendation.",
    cardType: "eligibility",
    cardTitle: "Eligibility Check: PM SVANidhi",
    badge: "Rule-Checked",
    points: [
      "Age criterion (18–100 years) satisfied",
      "Occupation requires Street Vendor status",
      "Requires Certificate of Vending or ULB Letter of Recommendation",
    ],
  },
  {
    id: "documents",
    label: "Documents",
    userPrompt: "What documents do I need for PM Kisan Samman Nidhi?",
    assistantReply:
      "For Pradhan Mantri Kisan Samman Nidhi (PM-KISAN), keep these officially listed documents ready before applying via pmkisan.gov.in or your nearest CSC:",
    cardType: "documents",
    cardTitle: "Document Guide — PM-KISAN",
    badge: "Source Verified",
    points: [
      "Aadhaar Card (Mandatory for DBT verification)",
      "Landholding / Cultivable land records in applicant's name",
      "Savings bank account / Bank passbook linked with Aadhaar",
    ],
  },
  {
    id: "compare",
    label: "Compare Schemes",
    userPrompt: "Compare PM Awas Yojana and PMAY-U 2.0.",
    assistantReply:
      "Both schemes support urban housing under MoHUA, but differ in structure and income limits:",
    cardType: "compare",
    cardTitle: "Side-by-Side Comparison",
    badge: "Database Grounded",
    points: [
      "PMAY-U 2.0: Tiered for EWS (≤₹3L), LIG (₹3–6L), MIG (₹6–9L) with up to ₹2.5L BLC aid",
      "PMAY (CLSS): Interest subsidy up to ₹2,67,000 on eligible home loans up to ₹18L",
      "Both exclude households where any family member already owns a pucca house in India",
    ],
  },
  {
    id: "procedure",
    label: "Application Steps",
    userPrompt: "How do I apply for Kisan Credit Card (KCC)?",
    assistantReply:
      "Kisan Credit Card supports both online bank portals and in-branch applications:",
    cardType: "procedure",
    cardTitle: "Application Procedure — KCC",
    badge: "Online & Offline",
    points: [
      "Visit your chosen commercial, cooperative, or rural bank website or branch",
      "Submit the KCC form with ID proof, address proof, landholding records, and cropping pattern",
      "Receive a reference number; the bank typically responds within 3–4 working days",
    ],
  },
];

function AskAiShowcase() {
  const [activeId, setActiveId] = useState(TOPICS[0].id);
  const topic = TOPICS.find((t) => t.id === activeId) || TOPICS[0];

  return (
    <Section className="border-t border-ivory-border bg-ivory-subtle/50 dark:border-white/[0.06] dark:bg-[#050505]">
      <Container>
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.1fr_0.95fr] lg:gap-14">
          {/* Conversation Preview */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="order-2 lg:order-1"
          >
            <Card className="overflow-hidden p-0 shadow-card dark:shadow-card-dark">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50/70 px-5 py-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                <span className="flex items-center gap-2 text-xs font-semibold text-ink dark:text-white">
                  <ClaimItAiIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                  Ask ClaimIt AI
                </span>
                <span className="text-[11px] text-gray-400 dark:text-[#8A8A8A]">
                  Grounded in ClaimIt scheme records
                </span>
              </div>

              <div className="flex flex-col gap-4 p-5 sm:p-6">
                {/* Topic selector */}
                <div className="flex flex-wrap gap-1.5">
                  {TOPICS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveId(item.id)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                        activeId === item.id
                          ? "border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-600/15 dark:text-brand-300"
                          : "border-gray-200 bg-white text-gray-600 hover:border-brand-300 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#B5B5B5]"
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* User Bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-md bg-brand-800 px-4 py-2.5 text-xs leading-relaxed text-white sm:text-sm">
                    {topic.userPrompt}
                  </div>
                </div>

                {/* Assistant Bubble */}
                <div className="flex items-start gap-3">
                  <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                    <ClaimItAiIcon className="h-4 w-4" />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-2xl rounded-tl-md border border-gray-100 bg-gray-50/50 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
                    <p className="text-xs leading-relaxed text-ink sm:text-sm dark:text-white">
                      {topic.assistantReply}
                    </p>

                    <div className="flex flex-col gap-2.5 rounded-xl border border-gray-100 bg-white p-3.5 dark:border-white/[0.06] dark:bg-[#0A0A0A]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-white">
                          {topic.cardType === "compare" ? (
                            <Scale className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                          ) : (
                            <FileCheck2 className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                          )}
                          {topic.cardTitle}
                        </span>
                        <Badge variant="soft" size="sm">
                          {topic.badge}
                        </Badge>
                      </div>

                      <ul className="flex flex-col gap-1.5">
                        {topic.points.map((pt) => (
                          <li
                            key={pt}
                            className="flex items-start gap-2 text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
                          >
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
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
            <Badge variant="outline">Ask ClaimIt AI</Badge>

            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
              Answers grounded in verified scheme records
            </h2>

            <p className="text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              Have a specific question? Ask ClaimIt AI to explain eligibility
              conditions, list required documents, outline application steps, or
              compare two schemes side by side — using your saved profile and
              tracked claims as context.
            </p>

            <Button as={Link} to="/ask-claimit" variant="secondary" className="mt-1">
              Open Ask ClaimIt AI
              <ArrowRight className="h-4 w-4" />
            </Button>
          </motion.div>
        </div>
      </Container>
    </Section>
  );
}

export { AskAiShowcase };
