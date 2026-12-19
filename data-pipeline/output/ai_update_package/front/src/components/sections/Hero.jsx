import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowRight, Compass, Layers } from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Container } from "@/components/ui/Container";
import { EligibilityDashboard } from "@/components/shared/EligibilityDashboard";

const TRUST_INDICATORS = [
  { icon: Layers, label: "Central & State Schemes" },
  { icon: ClaimItAiIcon, label: "AI Powered Matching" },
];

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  show: (delay = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1], delay },
  }),
};

function Hero() {
  return (
    <section className="relative overflow-hidden bg-ivory dark:bg-black">
      {/* Faint structural grid — subtle architectural depth */}
      <div className="pointer-events-none absolute inset-0 bg-grid-faint bg-[length:56px_56px] [mask-image:radial-gradient(ellipse_65%_55%_at_50%_0%,black,transparent)] dark:bg-grid-faint-dark" />

      <Container className="relative grid grid-cols-1 items-center gap-12 pt-10 pb-16 lg:grid-cols-2 lg:gap-14 lg:pt-14 lg:pb-24">
        <div className="flex flex-col items-start gap-7">
          <motion.div initial="hidden" animate="show" variants={fadeUp} custom={0}>
            <Badge variant="soft">
              <Compass className="h-3.5 w-3.5" />
              India&apos;s Personal Benefits Platform
            </Badge>
          </motion.div>

          <motion.h1
            initial="hidden"
            animate="show"
            variants={fadeUp}
            custom={0.08}
            className="text-balance text-display-md font-bold text-ink dark:text-white sm:text-display-lg lg:text-display-xl"
          >
            Find. Understand.
            <br />
            <span className="text-brand-600 dark:text-brand-400">Claim What&apos;s Yours.</span>
          </motion.h1>

          <motion.p
            initial="hidden"
            animate="show"
            variants={fadeUp}
            custom={0.16}
            className="max-w-lg text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]"
          >
            ClaimIt helps match you against verified government schemes,
            scholarships and subsidies — then shows you what
            you&apos;re eligible for and how to track your application.
          </motion.p>

          <motion.div
            initial="hidden"
            animate="show"
            variants={fadeUp}
            custom={0.24}
            className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row"
          >
            <Button as={Link} to="/eligibility" size="lg" className="w-full sm:w-auto">
              Check Eligibility
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button as={Link} to="/discover" size="lg" variant="secondary" className="w-full sm:w-auto">
              Explore Schemes
            </Button>
          </motion.div>

          <motion.div
            initial="hidden"
            animate="show"
            variants={fadeUp}
            custom={0.32}
            className="flex w-full flex-col gap-3 border-t border-ivory-border pt-7 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-8 sm:gap-y-3 dark:border-white/[0.06]"
          >
            {TRUST_INDICATORS.map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-[#B5B5B5]">
                <Icon className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" strokeWidth={2} />
                {label}
              </div>
            ))}
          </motion.div>
        </div>

        <div className="flex justify-center lg:justify-end">
          <EligibilityDashboard />
        </div>
      </Container>
    </section>
  );
}

export { Hero };
