import { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Accessible segmented tab control with a spring-animated active pill
 * (`layoutId`). Supports left/right arrow keyboard navigation.
 */
function SegmentedControl({
  options = [],
  value,
  onChange,
  layoutId,
  ariaLabel = "View options",
  size = "md",
  className,
}) {
  const generatedId = useId();
  const groupId = layoutId || `segmented-${generatedId}`;

  function handleKeyDown(e, index) {
    if (options.length < 2) return;
    let nextIndex = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % options.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = options.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const target = options[nextIndex];
      if (target && !target.disabled) {
        onChange?.(target.value);
        const btn = document.getElementById(`${groupId}-tab-${nextIndex}`);
        btn?.focus();
      }
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 dark:border-white/[0.08] dark:bg-[#0A0A0A]",
        className
      )}
    >
      {options.map((opt, index) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            id={`${groupId}-tab-${index}`}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={opt.disabled}
            onClick={() => onChange?.(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "relative cursor-pointer rounded-lg font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-40",
              size === "sm" ? "px-3 py-1.5 text-xs" : "px-3.5 py-2 text-xs sm:text-[13px]",
              active
                ? "text-white"
                : "text-gray-600 hover:text-ink dark:text-[#B5B5B5] dark:hover:text-white"
            )}
          >
            {active && (
              <motion.span
                layoutId={groupId}
                transition={{ type: "spring", stiffness: 460, damping: 36 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-lg bg-brand-600 shadow-soft"
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5 whitespace-nowrap">
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export { SegmentedControl };
