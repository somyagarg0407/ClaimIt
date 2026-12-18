import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Compass,
  FileText,
  UserRoundPen,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

const STEPS = [
  {
    number: "01",
    icon: UserRoundPen,
    title: "Create your profile",
    description:
      "Save your age, state, annual income, occupation, category, and education once.",
  },
  {
    number: "02",
    icon: Compass,
    title: "Discover relevant schemes",
    description:
      "Browse by category, filter criteria, or ask AI in plain language.",
  },
  {
    number: "03",
    icon: CheckCircle2,
    title: "Check your eligibility",
    description:
      "See which schemes match your profile and which rules require manual proof.",
  },
  {
    number: "04",
    icon: FileText,
    title: "Understand requirements",
    description:
      "Review structured benefits, mandatory documents, and online or offline steps.",
  },
  {
    number: "05",
    icon: ClipboardList,
    title: "Track your applications",
    description:
      "Prepare checklists, apply on official portals, and log progress in My Claims.",
  },
];

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: (delay = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1], delay },
  }),
};

function HowItWorks() {
  return (
    <Section id="how-it-works">
      <Container>
        <div className="mb-14 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
          <div className="flex max-w-2xl flex-col gap-4">
            <Badge variant="outline" className="w-fit">
              How ClaimIt Works
            </Badge>
            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
              Five clear steps from discovery to tracking
            </h2>
            <p className="text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              A transparent, citizen-first workflow designed around real
              government scheme requirements.
            </p>
          </div>
          <Button as={Link} to="/how-it-works" variant="secondary" className="shrink-0">
            See Detailed Guide
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((step, i) => (
            <motion.div
              key={step.number}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, amount: 0.25 }}
              variants={fadeUp}
              custom={i * 0.06}
              className="relative flex flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-6 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
                  <step.icon className="h-5 w-5" strokeWidth={2} />
                </div>
                <span className="tabular-mono text-xs font-semibold text-gray-400 dark:text-[#8A8A8A]">
                  {step.number}
                </span>
              </div>

              <h3 className="font-display text-base font-semibold text-ink dark:text-white">
                {step.title}
              </h3>

              <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                {step.description}
              </p>
            </motion.div>
          ))}
        </div>
      </Container>
    </Section>
  );
}

export { HowItWorks };
