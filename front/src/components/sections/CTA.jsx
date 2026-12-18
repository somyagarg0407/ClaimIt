import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";

function CTA() {
  return (
    <Section className="pt-4 pb-20 lg:pb-28">
      <Container>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden rounded-3xl border border-ivory-border bg-white/90 px-6 py-14 text-center shadow-card sm:px-14 sm:py-16 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:shadow-card-dark"
        >
          <div className="pointer-events-none absolute inset-0 bg-grid-faint bg-[length:48px_48px] opacity-60 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_50%,black,transparent)] dark:bg-grid-faint-dark dark:opacity-50" />

          <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-6">
            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
              Explore the schemes built for you
            </h2>
            <p className="max-w-lg text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
              Search verified Central and State schemes, evaluate your
              eligibility against official rules, and keep track of every
              application in one place.
            </p>
            <div className="flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
              <Button as={Link} to="/eligibility" size="lg" className="w-full sm:w-auto">
                Check Eligibility
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button as={Link} to="/discover" size="lg" variant="secondary" className="w-full sm:w-auto">
                Explore Schemes
              </Button>
            </div>
          </div>
        </motion.div>
      </Container>
    </Section>
  );
}

export { CTA };
