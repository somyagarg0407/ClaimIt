import { motion } from "framer-motion";
import { Compass, FileCheck2, ClipboardList, Sparkles } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

const PILLARS = [
  {
    icon: Compass,
    title: "Structured Scheme Discovery",
    description:
      "Search across Central and State welfare programs by category, state, income bracket, occupation, or plain-language query.",
  },
  {
    icon: FileCheck2,
    title: "Rule-Based Eligibility Checks",
    description:
      "Evaluate your profile directly against published age, income, location, and category conditions with clear pass/fail reasons.",
  },
  {
    icon: Sparkles,
    title: "Document & Process Clarity",
    description:
      "See mandatory and conditional documents, online or offline steps, and official government links in one standardized layout.",
  },
  {
    icon: ClipboardList,
    title: "Personal Claim Tracking",
    description:
      "Organize document readiness, track application stages from planning to decision, and save reference IDs in My Claims.",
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

function ProductIntro() {
  return (
    <Section className="border-t border-ivory-border bg-ivory-subtle/50 dark:border-white/[0.06] dark:bg-[#050505]">
      <Container>
        <div className="mx-auto mb-14 flex max-w-3xl flex-col items-center gap-4 text-center">
          <Badge variant="outline">Built for Clarity</Badge>
          <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Government benefits, organized into a single clear workflow
          </h2>
          <p className="max-w-2xl text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
            Find the government support you&apos;re eligible for, understand how to
            apply, and keep track of your applications — all in one place.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((pillar, i) => (
            <motion.div
              key={pillar.title}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, amount: 0.25 }}
              variants={fadeUp}
              custom={i * 0.08}
            >
              <Card hover className="flex h-full flex-col gap-4 p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
                  <pillar.icon className="h-5 w-5" strokeWidth={2} />
                </div>
                <div className="flex flex-col gap-2">
                  <h3 className="font-display text-base font-semibold text-ink dark:text-white">
                    {pillar.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                    {pillar.description}
                  </p>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      </Container>
    </Section>
  );
}

export { ProductIntro };
