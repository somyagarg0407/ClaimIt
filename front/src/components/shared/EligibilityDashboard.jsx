import { motion } from "framer-motion";
import { Lock, Wheat, ShieldPlus, GraduationCap, CheckCircle2, Bookmark, FolderOpen } from "lucide-react";

const examples = [
  { icon: Wheat,          name: "Agriculture Schemes", category: "For farmers and rural workers" },
  { icon: ShieldPlus,     name: "Healthcare Cover",       category: "Medical and health insurance" },
  { icon: GraduationCap,  name: "Education & Scholarships",  category: "For students of all levels" },
];

function EligibilityDashboard() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
      className="liquid-glass-surface relative w-full max-w-[480px] overflow-hidden rounded-[28px]"
    >
      <div className="flex items-center gap-3 border-b border-brand-800/[0.07] bg-white/40 px-5 py-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-brand-800/15 dark:bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-brand-800/15 dark:bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-brand-800/15 dark:bg-white/15" />
        </div>
        <div className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-brand-800/[0.08] bg-white/75 px-3 py-1.5 text-xs text-gray-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-sm dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#9A9A9A] dark:shadow-none">
          <Lock className="h-3 w-3 text-brand-700/70 dark:text-brand-400/80" />
          <span className="tabular-mono">app.claimit.in/discover</span>
        </div>
      </div>

      <div className="flex flex-col gap-5 p-6">
        <div className="grid grid-cols-2 gap-4">
          <div className="liquid-glass-panel flex flex-col justify-between gap-3.5 rounded-2xl p-4">
            <div className="flex items-center gap-2 text-gray-500 dark:text-[#9A9A9A]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand-600/15 bg-brand-50/85 text-brand-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-brand-400/20 dark:bg-brand-600/15 dark:text-brand-300 dark:shadow-none">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
              <span className="text-xs font-semibold tracking-tight">Eligibility Check</span>
            </div>
            <span className="font-display text-[1.0625rem] font-semibold leading-snug tracking-tight text-ink dark:text-white">
              Personalized results based on your profile
            </span>
          </div>

          <div className="liquid-glass-panel flex flex-col justify-between gap-3.5 rounded-2xl p-4">
            <div className="flex items-center gap-2 text-gray-500 dark:text-[#9A9A9A]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand-600/15 bg-brand-50/85 text-brand-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-brand-400/20 dark:bg-brand-600/15 dark:text-brand-300 dark:shadow-none">
                <FolderOpen className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
              <span className="text-xs font-semibold tracking-tight">Scheme Database</span>
            </div>
            <span className="font-display text-[1.0625rem] font-semibold leading-snug tracking-tight text-ink dark:text-white">
              Curated government schemes
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand-500/30 bg-gradient-to-br from-[#17645F] via-[#17645F]/95 to-[#207972] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_14px_30px_-12px_rgba(23,100,95,0.45)] transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_18px_36px_-12px_rgba(23,100,95,0.52)]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-sm">
              <Bookmark className="h-4 w-4" strokeWidth={2} />
            </div>
            <span className="text-sm font-medium text-white/85">Save &amp; Track</span>
          </div>
          <span className="text-right text-sm font-semibold text-white">Bookmark schemes to apply later</span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-400 dark:text-[#8A8A8A]">
            Discover Categories
          </span>
          {examples.map((scheme) => (
            <div
              key={scheme.name}
              className="flex items-center justify-between rounded-xl border border-transparent px-2.5 py-2.5 transition-all duration-200 hover:border-brand-800/[0.08] hover:bg-white/65 dark:hover:border-white/[0.07] dark:hover:bg-white/[0.04]"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-600/12 bg-brand-50/85 text-brand-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-brand-400/15 dark:bg-brand-600/12 dark:text-brand-300 dark:shadow-none">
                  <scheme.icon className="h-4 w-4" strokeWidth={2} />
                </div>
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-ink dark:text-white">{scheme.name}</span>
                  <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">{scheme.category}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

export { EligibilityDashboard };
