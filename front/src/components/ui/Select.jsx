import { forwardRef } from "react";
import { AlertCircle, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Generic styled <select>. Kept as a plain native element (not a custom
 * listbox) so it stays keyboard- and screen-reader-accessible for free.
 * Used by FilterPanel and the Eligibility form; reusable for any future
 * form (Register, Profile settings, etc).
 */
const Select = forwardRef(({ className, label, error, id, options = [], style, ...props }, ref) => {
  const selectId = id || props.name;

  return (
    <label htmlFor={selectId} className="flex flex-col gap-1.5">
      {label && <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">{label}</span>}
      <span className="relative flex items-center">
        <select
          ref={ref}
          id={selectId}
          style={{
            WebkitAppearance: "none",
            MozAppearance: "none",
            appearance: "none",
            ...style,
          }}
          className={cn(
            "h-11 w-full appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm font-medium text-ink transition-colors duration-200 hover:border-brand-300 focus:border-brand-400 focus:outline-none",
            "dark:border-white/[0.08] dark:bg-[#111111] dark:text-white dark:hover:border-brand-500/40 dark:focus:border-brand-500",
            error && "border-ink focus:border-ink dark:border-red-500/50",
            className
          )}
          aria-invalid={!!error}
          aria-describedby={error ? `${selectId}-error` : undefined}
          {...props}
        >
          {options.map((opt) => {
            const value = typeof opt === "string" ? opt : opt.value;
            const label = typeof opt === "string" ? opt : opt.label;
            return (
              <option key={value} value={value}>
                {label}
              </option>
            );
          })}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-gray-400 dark:text-[#8A8A8A]" strokeWidth={2} />
      </span>
      {error && (
        <span id={`${selectId}-error`} className="flex items-center gap-1 text-xs font-medium text-ink dark:text-red-400">
          <AlertCircle className="h-3 w-3 shrink-0" strokeWidth={2} />
          {error}
        </span>
      )}
    </label>
  );
});
Select.displayName = "Select";

export { Select };
