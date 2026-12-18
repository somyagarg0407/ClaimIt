import { motion } from "framer-motion";
import {
  ExternalLink,
  FileSearch,
  Info,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

const TRUST_PRINCIPLES = [
  {
    icon: FileSearch,
    title: "Official Scheme Sources",
    description:
      "Every scheme record references its implementing ministry or department and links to official government portals or myScheme pages.",
  },
  {
    icon: ShieldCheck,
    title: "Explicit Verification Status",
    description:
      "When document lists or secondary rules are unverified, ClaimIt labels them transparently instead of guessing or filling in missing details.",
  },
  {
    icon: ExternalLink,
    title: "Direct Official Portals",
    description:
      "ClaimIt never acts as a middleman. Applications are always submitted directly on official Central or State government portals.",
  },
  {
    icon: Lock,
    title: "Profile-Only Privacy",
    description:
      "Your profile details are used strictly to evaluate scheme eligibility and personalize guidance — we never collect sensitive document uploads.",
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

function TrustTransparency() {
  return (
    <Section>
      <Container>
        <div className="mx-auto mb-14 flex max-w-2xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <ShieldCheck className="h-3.5 w-3.5" />
            Trust &amp; Transparency
          </Badge>
          <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Built on verifiable sources and honest disclosures
          </h2>
          <p className="text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
            Benefit eligibility requires precision. ClaimIt separates confirmed
            rules from conditions that must be verified by an official portal.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_PRINCIPLES.map((item, i) => (
            <motion.div
              key={item.title}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, amount: 0.25 }}
              variants={fadeUp}
              custom={i * 0.07}
            >
              <Card className="flex h-full flex-col gap-4 p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
                  <item.icon className="h-5 w-5" strokeWidth={2} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <h3 className="font-display text-base font-semibold text-ink dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                    {item.description}
                  </p>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>

        <div className="mt-8 flex items-start gap-3 rounded-2xl border border-gray-200 bg-gray-50/70 p-5 text-xs leading-relaxed text-gray-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#B5B5B5]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
          <span>
            <strong>Informational Disclaimer:</strong> ClaimIt is an independent
            benefits discovery and application tracking platform and is not
            affiliated with the Government of India or any State Government.
            Final eligibility, verification, and benefit disbursement are always
            determined by the respective government department.
          </span>
        </div>
      </Container>
    </Section>
  );
}

export { TrustTransparency };
