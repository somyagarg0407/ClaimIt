import { Link } from "react-router-dom";
import { m } from "framer-motion";
import {
  Mail,
  ExternalLink,
  Code2,
  Zap,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { usePageTitle } from "@/lib/usePageTitle";

const MILESTONES = [
  {
    step: "01",
    icon: Zap,
    title: "The problem",
    body: "India offers hundreds of central and state government welfare schemes. Most citizens never access them — not because they don't qualify, but because the rules are buried, jargon-heavy, and difficult to navigate without assistance.",
  },
  {
    step: "02",
    icon: ClaimItAiIcon,
    title: "The insight",
    body: "AI can read eligibility rules the way a policy expert would, match them against a citizen's profile in milliseconds, and surface only the schemes that matter — in plain language, instantly.",
  },
  {
    step: "03",
    icon: Code2,
    title: "The build",
    body: "ClaimIt was designed and built solo — every component, every route, every design decision made from scratch. Version 1.0 covers discovery, eligibility checking, saved schemes, claim tracking, and a full dark/light theme system.",
  },
];

const STATS = [
  { value: "Central & State", label: "Verified schemes" },
  { value: "1", label: "Developer" },
  { value: "0", label: "Middlemen" },
  { value: "Free", label: "Forever" },
];

const FOUNDER_PRINCIPLES = [
  "Deterministic Eligibility Engine",
  "Source-Linked Scheme Records",
  "Built for Clarity",
];

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  show: (d = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1], delay: d },
  }),
};

function About() {
  usePageTitle("About");

  return (
    <>
      {/* ── Editorial Hero ──────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-ivory pt-16 pb-14 lg:pt-24 lg:pb-20 dark:bg-black">
        <div className="pointer-events-none absolute inset-0 bg-grid-faint bg-[length:56px_56px] [mask-image:radial-gradient(ellipse_65%_55%_at_50%_0%,black,transparent)] dark:bg-grid-faint-dark" />

        <Container className="relative">
          <m.div
            initial="hidden"
            animate="show"
            variants={fadeUp}
            className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center"
          >
            <Badge
              variant="soft"
              className="border-brand-600/15 bg-white/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md dark:border-brand-400/20 dark:bg-brand-600/15 dark:shadow-none"
            >
              <ClaimItAiIcon className="h-3.5 w-3.5" />
              About ClaimIt
            </Badge>

            <h1 className="text-balance text-display-sm font-bold tracking-tight text-ink sm:text-display-md lg:text-display-lg dark:text-white">
              Built for the{" "}
              <span className="text-brand-600 dark:text-brand-400">
                citizens who were always eligible
              </span>{" "}
              — just never told.
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-gray-600 sm:text-lg dark:text-[#B5B5B5]">
              ClaimIt is an independent platform that helps Indian citizens discover,
              understand, and track the government schemes they qualify for — free, in
              plain language, with zero paperwork required to get started.
            </p>
          </m.div>

          {/* ── Frosted Metrics Strip ──────────────────────────────── */}
          <m.div
            initial="hidden"
            whileInView="show"
            viewport={{ once: true }}
            variants={fadeUp}
            custom={0.12}
            className="mx-auto mt-12 max-w-4xl"
          >
            <div className="liquid-glass-surface grid grid-cols-2 divide-x divide-y divide-brand-800/[0.08] overflow-hidden rounded-2xl sm:grid-cols-4 sm:divide-y-0 dark:divide-white/[0.08]">
              {STATS.map(({ value, label }) => (
                <div
                  key={label}
                  className="flex flex-col items-center justify-center gap-1.5 px-6 py-7 text-center"
                >
                  <span className="tabular-mono text-2xl font-bold tracking-tight text-brand-700 dark:text-brand-300">
                    {value}
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-gray-500 dark:text-[#9A9A9A]">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </m.div>
        </Container>
      </section>

      {/* ── Story Composition ───────────────────────────────────── */}
      <Section className="pt-10 pb-20 lg:pt-14 lg:pb-24">
        <Container>
          <m.div
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.3 }}
            variants={fadeUp}
            className="mx-auto mb-12 flex max-w-2xl flex-col items-center gap-3 text-center"
          >
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-700 dark:text-brand-400">
              Why It Exists
            </span>
            <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white">
              From fragmented portals to clear guidance
            </h2>
            <p className="text-base leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
              Every part of ClaimIt was shaped around clarity, deterministic accuracy,
              and respect for citizens&apos; time.
            </p>
          </m.div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
            {MILESTONES.map((milestone, i) => (
              <m.div
                key={milestone.title}
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, amount: 0.3 }}
                variants={fadeUp}
                custom={i * 0.08}
                className="h-full"
              >
                <div className="liquid-glass-card liquid-glass-card-hover flex h-full flex-col gap-5 rounded-2xl p-7">
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-600/15 bg-brand-50/90 text-brand-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-brand-400/20 dark:bg-brand-600/15 dark:text-brand-300 dark:shadow-none">
                      <milestone.icon className="h-5 w-5" strokeWidth={2} />
                    </div>
                    <span className="tabular-mono text-xs font-semibold text-gray-400 dark:text-[#787878]">
                      {milestone.step}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <h3 className="font-display text-xl font-semibold tracking-tight text-ink dark:text-white">
                      {milestone.title}
                    </h3>
                    <p className="text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      {milestone.body}
                    </p>
                  </div>
                </div>
              </m.div>
            ))}
          </div>
        </Container>
      </Section>

      {/* ── Founder Story Section ───────────────────────────────── */}
      <Section className="border-y border-ivory-border/80 bg-ivory-subtle/50 dark:border-white/[0.06] dark:bg-white/[0.015]">
        <Container>
          <div className="mx-auto max-w-5xl">
            <m.div
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, amount: 0.3 }}
              variants={fadeUp}
              className="mb-12 flex flex-col items-center gap-3 text-center"
            >
              <Badge
                variant="outline"
                className="border-brand-800/15 bg-white/70 text-brand-800 backdrop-blur-sm dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-brand-300"
              >
                The Maker
              </Badge>
              <h2 className="text-balance text-display-sm font-bold text-ink sm:text-display-md dark:text-white">
                Meet the founder
              </h2>
              <p className="max-w-xl text-base leading-relaxed text-gray-500 sm:text-lg dark:text-[#B5B5B5]">
                ClaimIt is a solo-built project — designed, engineered, and shipped by
                one developer who believed the problem was worth solving properly.
              </p>
            </m.div>

            <m.div
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, amount: 0.2 }}
              variants={fadeUp}
              custom={0.08}
            >
              <div className="liquid-glass-surface overflow-hidden rounded-3xl">
                <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] lg:grid-cols-[340px_1fr]">
                  {/* Photo — Founder portrait served as WebP with JPEG fallback */}
                  <div className="relative aspect-[4/5] w-full shrink-0 overflow-hidden border-b border-brand-800/[0.08] bg-ivory-muted md:aspect-auto md:min-h-[420px] md:border-r md:border-b-0 dark:border-white/[0.08] dark:bg-[#111111]">
                    <picture className="block h-full w-full">
                      <source srcSet="/founder.webp?v=3" type="image/webp" />
                      <img
                        src="/founder.jpg?v=3"
                        alt="Somya Garg — Founder & Developer of ClaimIt"
                        width={680}
                        height={907}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-[42%_22%]"
                        draggable={false}
                      />
                    </picture>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ivory-muted/90 md:hidden dark:from-[#0E0F13]/90" />
                  </div>

                  {/* Bio & Editorial Presentation */}
                  <div className="flex flex-col justify-center gap-6 p-7 sm:p-10 lg:p-12">
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.1em] text-brand-700 dark:text-brand-400">
                        Founder &amp; Sole Developer
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl dark:text-white">
                          Somya Garg
                        </h3>
                        <Badge variant="soft" size="sm">
                          Builder
                        </Badge>
                      </div>
                    </div>

                    <blockquote className="border-l-2 border-brand-600/45 pl-4 text-base font-medium leading-relaxed text-ink dark:border-brand-400/45 dark:text-white">
                      Every citizen deserves to know which public benefits they qualify
                      for — without middlemen, confusion, or hidden conditions.
                    </blockquote>

                    <div className="flex flex-col gap-3.5 text-[0.9375rem] leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      <p>
                        I built ClaimIt because navigating welfare portals should never
                        feel harder than the eligibility rules themselves. This
                        platform pairs structured deterministic rules with natural-language
                        assistance to close that gap, one verified scheme at a time.
                      </p>
                      <p>
                        From the React component system and theme architecture to the
                        eligibility engine and AI retrieval pipeline, ClaimIt v1.0 was
                        crafted end-to-end as a reliable civic software product.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {FOUNDER_PRINCIPLES.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center gap-1.5 rounded-full border border-brand-800/10 bg-white/70 px-3 py-1 text-xs font-medium text-gray-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#D0D0D0]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400" />
                          {item}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 border-t border-brand-800/[0.08] pt-5 dark:border-white/[0.08]">
                      <a
                        href="mailto:claimit.india@gmail.com"
                        className="inline-flex items-center gap-2 rounded-xl border border-brand-800/12 bg-white/75 px-4 py-2.5 text-sm font-medium text-gray-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] transition-all duration-200 hover:border-brand-600/35 hover:bg-brand-25 hover:text-brand-800 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#D0D0D0] dark:shadow-none dark:hover:border-brand-400/35 dark:hover:bg-brand-600/15 dark:hover:text-brand-300"
                      >
                        <Mail className="h-4 w-4 text-brand-700 dark:text-brand-400" strokeWidth={2} />
                        claimit.india@gmail.com
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </m.div>
          </div>
        </Container>
      </Section>

      {/* ── CTA ────────────────────────────────────────────────── */}
      <Section className="py-16 lg:py-24">
        <Container>
          <m.div
            initial="hidden"
            whileInView="show"
            viewport={{ once: true }}
            variants={fadeUp}
            className="mx-auto max-w-3xl"
          >
            <div className="liquid-glass-surface flex flex-col items-center gap-6 rounded-3xl p-8 text-center sm:p-12">
              <h2 className="text-balance font-display text-display-sm font-bold text-ink dark:text-white">
                Questions or ideas? Reach out.
              </h2>
              <p className="max-w-lg text-base leading-relaxed text-gray-600 sm:text-lg dark:text-[#B5B5B5]">
                ClaimIt is actively evolving. If you have feedback, dataset suggestions,
                or partnership ideas — I&apos;d love to hear from you.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <Button as={Link} to="/contact" size="lg">
                  Contact Us
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button as={Link} to="/eligibility" variant="secondary" size="lg">
                  Try ClaimIt Free
                  <ExternalLink className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </m.div>
        </Container>
      </Section>
    </>
  );
}

export default About;
