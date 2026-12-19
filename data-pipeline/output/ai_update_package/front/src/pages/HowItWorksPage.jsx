import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Compass,
  FileCheck2,
  FileText,
  Globe,
  Info,
  ShieldCheck,
  SlidersHorizontal,
  UserRoundPen,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { usePageTitle } from "@/lib/usePageTitle";

const JOURNEY_STEPS = [
  {
    id: "step-profile",
    number: "01",
    icon: UserRoundPen,
    title: "Create Your Profile",
    summary:
      "Your profile is the foundation for every eligibility check and AI recommendation in ClaimIt.",
    details:
      "Enter core attributes once — Age, Gender, State, Annual Income, Occupation, Social Category, and Education — plus optional indicators like Rural/Urban residence, BPL status, Minority status, or certified Disability percentage. You can update these anytime as your situation changes.",
    bullets: [
      "Used strictly for deterministic eligibility evaluation and personalized guidance",
      "No government ID uploads or sensitive document storage required",
      "Supports preferred language settings across AI explanations",
    ],
    ctaLabel: "Complete Your Profile",
    ctaTo: "/profile",
    preview: {
      title: "Profile Attributes Used for Checks",
      items: [
        { k: "Core Fields", v: "Age, Gender, State, Income, Occupation, Category, Education" },
        { k: "Optional Flags", v: "Rural/Urban Residence, BPL Cardholder, Minority, Disability %" },
        { k: "Privacy Rule", v: "Stored only on your account for eligibility matching" },
      ],
    },
  },
  {
    id: "step-discover",
    number: "02",
    icon: Compass,
    title: "Discover Government Schemes",
    summary:
      "Find relevant Central and State schemes through structured filters or plain-language AI search.",
    details:
      "On the Discover page, you can filter schemes by category, state, age range, gender, occupation, income slab, social category, and benefit type — or describe your goal in ClaimIt AI Discovery to surface relevant open schemes alongside their eligibility compatibility.",
    bullets: [
      "Keyword search across scheme names, descriptions, and tags",
      "AI Discovery separates active schemes from closed or upcoming ones",
      "Bookmark schemes directly into My Schemes for later comparison",
    ],
    ctaLabel: "Open Discover",
    ctaTo: "/discover",
    preview: {
      title: "Two Ways to Search",
      items: [
        { k: "Structured Filters", v: "State, Age, Gender, Occupation, Income, Category, Benefit Type" },
        { k: "AI Discovery", v: "Natural-language search combined with your saved profile" },
        { k: "Quick Saving", v: "Bookmark any scheme card to review in My Schemes" },
      ],
    },
  },
  {
    id: "step-eligibility",
    number: "03",
    icon: ShieldCheck,
    title: "Check Your Eligibility",
    summary:
      "Get deterministic rule-based results with transparent reasons for every matched scheme.",
    details:
      "Visit the Eligibility page to run a check across active schemes against your saved profile. If required fields are missing, ClaimIt tells you exactly which fields to fill in. For each scheme, you can also request an AI Eligibility Explanation that breaks down matched conditions, unmatched rules, and manual verification notices.",
    bullets: [
      "No arbitrary match percentages — outcomes follow published eligibility rules",
      "Flags complex conditions (e.g., landholding caps or BPL lists) for official verification",
      "Shows exactly what profile information is missing if a check cannot be completed",
    ],
    ctaLabel: "Run Eligibility Check",
    ctaTo: "/eligibility",
    preview: {
      title: "Compatibility Outcomes",
      items: [
        { k: "Eligible", v: "All evaluated profile criteria satisfy scheme rules" },
        { k: "Potentially Eligible", v: "Core rules match; department verification needed" },
        { k: "Not Eligible", v: "Explicit mismatch on age, state, income, or occupation" },
      ],
    },
  },
  {
    id: "step-details",
    number: "04",
    icon: FileText,
    title: "Understand Benefits and Documents",
    summary:
      "Every scheme opens in one standardized detail layout so nothing critical gets buried.",
    details:
      "Each Scheme Details page organizes information into clear sections: Overview, Key Benefits (including income-tiered benefits where applicable), Eligibility Criteria and Exclusions, Required Documents (distinguishing Mandatory vs Conditional), Online or Offline application steps, and Application Information.",
    bullets: [
      "If official documents aren't yet verified, ClaimIt states so clearly instead of guessing",
      "Direct links open the official government portal and source references",
      "Review processing duration and application deadlines when published",
    ],
    ctaLabel: "Browse Scheme Details",
    ctaTo: "/discover",
    preview: {
      title: "Standardized Scheme Layout",
      items: [
        { k: "Benefits & Rules", v: "Structured benefit blocks, income tiers, and exclusions" },
        { k: "Documents Grid", v: "Mandatory vs Conditional badges with honest fallback notice" },
        { k: "How to Apply", v: "Numbered online/offline steps with official portal links" },
      ],
    },
  },
  {
    id: "step-tracking",
    number: "05",
    icon: ClipboardList,
    title: "Start Tracking Your Application",
    summary:
      "Keep your document checklist, portal acknowledgement ID, and progress organized in My Claims.",
    details:
      "Saving a scheme in My Schemes keeps it bookmarked. When you decide to pursue an application, click Start Tracking Application to add it to My Claims. From there, mark documents as Not Prepared, Ready, or Submitted, update your 6-stage status, save your official acknowledgement number, and keep private notes.",
    bullets: [
      "Six workflow stages from Planning to Apply through Decision Received",
      "Confirm-prompt safeguards before marking Submitted, Approved, or Rejected",
      "Submissions always happen on the official government portal — ClaimIt tracks your workflow",
    ],
    ctaLabel: "View My Claims",
    ctaTo: "/my-claims",
    preview: {
      title: "My Claims Workflow Stages",
      items: [
        { k: "Preparation", v: "Planning to Apply -> Preparing Documents -> Ready to Submit" },
        { k: "Submission", v: "Apply on official portal -> record Application Reference ID" },
        { k: "Follow-up", v: "Under Review -> Approved / Rejected / On Hold + private notes" },
      ],
    },
  },
  {
    id: "step-ai",
    number: "06",
    icon: ClaimItAiIcon,
    title: "Get Assistance Through Ask ClaimIt AI",
    summary:
      "Use conversational guidance grounded in verified database records, your profile, and your claims.",
    details:
      "Open Ask ClaimIt AI whenever you want to compare two schemes side-by-side, understand why you qualify or don't qualify, review your document checklist against your tracked claims, or ask follow-up questions about application procedures.",
    bullets: [
      "Conversations are saved in your sidebar so you can rename or revisit threads",
      "Generates structured comparison tables, eligibility cards, and document guides",
      "Clearly labels when deterministic fallback guidance is used",
    ],
    ctaLabel: "Ask ClaimIt AI",
    ctaTo: "/ask-claimit",
    preview: {
      title: "What Ask ClaimIt AI Supports",
      items: [
        { k: "Scheme Comparison", v: "Side-by-side table of benefits, eligibility, docs, and status" },
        { k: "Document Guidance", v: "Synced with your My Claims checklist when tracked" },
        { k: "Profile Context", v: "Evaluates questions against your saved profile & claims" },
      ],
    },
  },
];

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] },
  },
};

function HowItWorksPage() {
  usePageTitle("How It Works");

  return (
    <>
      {/* Header */}
      <Section className="pt-12 pb-12 lg:pt-16 lg:pb-16">
        <Container>
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-5 text-center">
            <Badge variant="soft">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Step-by-Step Platform Guide
            </Badge>
            <h1 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md lg:text-display-lg">
              How ClaimIt works from start to finish
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              See how each part of ClaimIt works together — from setting up your
              profile and checking eligibility to organizing documents and
              tracking your applications on official portals.
            </p>

            {/* Quick step pills */}
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {JOURNEY_STEPS.map((step) => (
                <a
                  key={step.id}
                  href={`#${step.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-brand-300 hover:text-brand-700 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#B5B5B5] dark:hover:border-brand-500/40 dark:hover:text-brand-400"
                >
                  <span className="tabular-mono text-[11px] font-semibold text-brand-600 dark:text-brand-400">
                    {step.number}
                  </span>
                  {step.title}
                </a>
              ))}
            </div>
          </div>
        </Container>
      </Section>

      {/* 6 Step Walkthrough */}
      <Section className="border-t border-ivory-border bg-ivory-subtle/50 pt-12 pb-20 dark:border-white/[0.06] dark:bg-[#050505]">
        <Container className="flex flex-col gap-10">
          {JOURNEY_STEPS.map((step, index) => {
            const StepIcon = step.icon;
            const isEven = index % 2 === 1;

            return (
              <motion.div
                key={step.id}
                id={step.id}
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, amount: 0.2 }}
                variants={fadeUp}
                className="scroll-mt-24"
              >
                <Card className="overflow-hidden p-6 sm:p-8 lg:p-10">
                  <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-10">
                    <div
                      className={`flex flex-col gap-5 ${
                        isEven ? "lg:order-2" : "lg:order-1"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
                          <StepIcon className="h-5 w-5" strokeWidth={2} />
                        </div>
                        <div className="flex flex-col">
                          <span className="tabular-mono text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                            Step {step.number}
                          </span>
                          <h2 className="font-display text-xl font-bold text-ink dark:text-white sm:text-2xl">
                            {step.title}
                          </h2>
                        </div>
                      </div>

                      <p className="text-base font-medium leading-relaxed text-ink dark:text-white">
                        {step.summary}
                      </p>

                      <p className="text-sm leading-relaxed text-gray-600 sm:text-[0.9375rem] dark:text-[#B5B5B5]">
                        {step.details}
                      </p>

                      <ul className="flex flex-col gap-2">
                        {step.bullets.map((bullet) => (
                          <li
                            key={bullet}
                            className="flex items-start gap-2.5 text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]"
                          >
                            <CheckCircle2
                              className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400"
                              strokeWidth={2}
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="pt-1">
                        <Button as={Link} to={step.ctaTo} variant="secondary" size="sm">
                          {step.ctaLabel}
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Structured Preview Block */}
                    <div
                      className={`flex flex-col gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-5 dark:border-white/[0.06] dark:bg-white/[0.03] ${
                        isEven ? "lg:order-1" : "lg:order-2"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-gray-200/70 pb-3 dark:border-white/[0.06]">
                        <span className="text-xs font-semibold text-ink dark:text-white">
                          {step.preview.title}
                        </span>
                        <Badge variant="outline" size="sm">
                          Step {step.number}
                        </Badge>
                      </div>

                      <div className="flex flex-col gap-3">
                        {step.preview.items.map((item) => (
                          <div
                            key={item.k}
                            className="flex flex-col gap-1 rounded-xl border border-gray-100 bg-white p-3.5 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
                          >
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">
                              {item.k}
                            </span>
                            <span className="text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                              {item.v}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>
              </motion.div>
            );
          })}

          {/* Honest Scope & Official Portal Note */}
          <Card className="flex flex-col gap-4 border-brand-100 bg-brand-25/50 p-6 sm:flex-row sm:items-center sm:justify-between dark:border-brand-600/25 dark:bg-brand-600/[0.06]">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand-700 dark:text-brand-400" />
              <div className="flex flex-col gap-1">
                <h3 className="font-display text-sm font-semibold text-ink dark:text-white">
                  Where applications are submitted
                </h3>
                <p className="max-w-2xl text-xs leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                  ClaimIt helps you discover schemes, check eligibility, prepare
                  document checklists, and track your application progress.
                  Official submissions and approvals always happen directly on
                  the respective government portal.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2.5">
              <Button as={Link} to="/discover" size="sm">
                <Globe className="h-3.5 w-3.5" />
                Explore Schemes
              </Button>
              <Button as={Link} to="/eligibility" variant="secondary" size="sm">
                <FileCheck2 className="h-3.5 w-3.5" />
                Check Eligibility
              </Button>
            </div>
          </Card>
        </Container>
      </Section>
    </>
  );
}

export default HowItWorksPage;
