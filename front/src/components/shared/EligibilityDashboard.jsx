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
      className="relative w-full max-w-[480px] overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-lift dark:border-white/[0.06] dark:bg-[#0A0A0A] dark:shadow-lift-dark"
    >
      <div className="flex items-center gap-3 border-b border-gray-100 bg-gray-50/70 px-5 py-3.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-gray-200 dark:bg-white/10" />
          <span className="h-2.5 w-2.5 rounded-full bg-gray-200 dark:bg-white/10" />
          <span className="h-2.5 w-2.5 rounded-full bg-gray-200 dark:bg-white/10" />
        </div>
        <div className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-400 dark:border-white/[0.08] dark:bg-[#111111] dark:text-[#8A8A8A]">
          <Lock className="h-3 w-3" />
          <span className="tabular-mono">app.claimit.in/discover</span>
        </div>
      </div>

      <div className="flex flex-col gap-5 p-6">
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-gray-100 p-4 dark:border-white/[0.06]">
            <div className="flex items-center gap-2 text-gray-400 dark:text-[#8A8A8A]">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-xs font-medium">Eligibility Check</span>
            </div>
            <span className="text-lg font-semibold leading-tight text-ink dark:text-white">Personalized results based on your profile</span>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-gray-100 p-4 dark:border-white/[0.06]">
            <div className="flex items-center gap-2 text-gray-400 dark:text-[#8A8A8A]">
              <FolderOpen className="h-4 w-4" />
              <span className="text-xs font-medium">Scheme Database</span>
            </div>
            <span className="text-lg font-semibold leading-tight text-ink dark:text-white">Thousands of government schemes</span>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl bg-brand-gradient p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white">
              <Bookmark className="h-4 w-4" />
            </div>
            <span className="text-sm font-medium text-white/80">Save & Track</span>
          </div>
          <span className="text-sm font-semibold text-white">Bookmark schemes to apply later</span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#8A8A8A]">
            Discover Categories
          </span>
          {examples.map((scheme) => (
            <div
              key={scheme.name}
              className="flex items-center justify-between rounded-xl px-2 py-3 transition-colors hover:bg-brand-25 dark:hover:bg-brand-600/10"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
                  <scheme.icon className="h-4 w-4" strokeWidth={2} />
                </div>
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-ink dark:text-white">{scheme.name}</span>
                  <span className="text-xs text-gray-400 dark:text-[#8A8A8A]">{scheme.category}</span>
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
