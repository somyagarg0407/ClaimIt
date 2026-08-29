import { Filter, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";

function RecommendationBanner({ matchCount = 0, onImprove }) {
  return (
    <div className="flex flex-col items-start gap-5 rounded-2xl border border-brand-100 bg-brand-25/60 p-6 sm:flex-row sm:items-center sm:justify-between dark:border-brand-600/20 dark:bg-brand-600/10">
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-600/20 dark:text-brand-400">
          <Filter className="h-5 w-5" strokeWidth={2.5} />
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-brand-800 dark:text-brand-400">
            Active Search
          </div>
          <p className="text-[0.9375rem] font-medium text-ink dark:text-white">
            Found{" "}
            <span className="tabular-mono font-semibold">{matchCount}</span>{" "}
            schemes matching your criteria.
          </p>
          <p className="text-sm text-gray-500 dark:text-[#B5B5B5]">Adjust filters to narrow down the results.</p>
        </div>
      </div>

      <Button variant="secondary" size="sm" onClick={onImprove} className="shrink-0">
        Adjust Filters
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

export { RecommendationBanner };
