import { ArrowUpRight, Building2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

/**
 * Scheme teaser card used in the landing page's "Popular Schemes" grid.
 * Highlights category, department, concise benefit description, and estimated
 * benefit without fabricated match percentages or processing durations.
 */
function SchemeCard({
  icon: Icon,
  name,
  category,
  department,
  description,
  benefit,
  ...rest
}) {
  return (
    <Card
      {...rest}
      hover
      className="group relative flex h-full flex-col gap-4 p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/10 dark:text-brand-400">
          <Icon className="h-5 w-5" strokeWidth={2} />
        </div>
        {category && (
          <Badge variant="outline" size="sm" className="w-fit shrink-0">
            {category}
          </Badge>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <h3 className="font-display line-clamp-2 text-base font-semibold leading-snug text-ink dark:text-white">
          {name}
        </h3>
        {department && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
            <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span className="truncate">{department}</span>
          </p>
        )}
      </div>

      {description && (
        <p className="line-clamp-2 min-h-[2.625rem] text-sm leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
          {description}
        </p>
      )}

      <div className="mt-auto flex items-end justify-between gap-3 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-gray-400 dark:text-[#8A8A8A]">
            Estimated Benefit
          </span>
          <span
            title={benefit}
            className="line-clamp-2 break-words text-sm font-semibold text-ink dark:text-white"
          >
            {benefit}
          </span>
        </div>

        <ArrowUpRight className="h-4 w-4 shrink-0 text-gray-300 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-600 dark:text-white/25 dark:group-hover:text-brand-400" />
      </div>
    </Card>
  );
}

export { SchemeCard };
