import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Large search input used across Discover, My Schemes, My Claims, and Help.
 */
function SearchBar({
  value,
  onChange,
  placeholder = "Search schemes, scholarships, pensions...",
  className,
}) {
  const hasValue = typeof value === "string" && value.length > 0;

  return (
    <div
      className={cn(
        "liquid-glass-input flex h-14 items-center gap-3 rounded-full px-5 transition-all duration-200 focus-within:border-brand-400 focus-within:shadow-card",
        "dark:focus-within:border-brand-500/70 dark:focus-within:shadow-card-dark",
        className
      )}
    >
      <Search
        aria-hidden="true"
        className="h-5 w-5 shrink-0 text-gray-400 dark:text-[#8A8A8A]"
        strokeWidth={2}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-full flex-1 bg-transparent text-[0.9375rem] text-ink placeholder:text-gray-400 focus:outline-none dark:text-white dark:placeholder:text-[#8A8A8A]"
      />
      {hasValue && (
        <button
          type="button"
          onClick={() => onChange?.("")}
          aria-label="Clear search"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-400 transition-colors duration-150 hover:bg-gray-100 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.08] dark:hover:text-white"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

export { SearchBar };
