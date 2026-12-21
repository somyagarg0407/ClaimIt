import { forwardRef } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Accessible toggle switch built on a real checkbox input with a crisp
 * Motion spring thumb and clear focus-visible ring.
 */
const Switch = forwardRef(
  ({ className, label, description, checked, onChange, id, ...props }, ref) => {
    const switchId = id || props.name;

    return (
      <label
        htmlFor={switchId}
        className="flex cursor-pointer items-center justify-between gap-4 rounded-xl py-0.5"
      >
        {(label || description) && (
          <span className="flex flex-col gap-0.5">
            {label && (
              <span className="text-sm font-medium text-ink dark:text-white">
                {label}
              </span>
            )}
            {description && (
              <span className="text-xs text-gray-500 dark:text-[#8A8A8A]">
                {description}
              </span>
            )}
          </span>
        )}
        <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
          <input
            ref={ref}
            id={switchId}
            type="checkbox"
            role="switch"
            checked={checked}
            onChange={onChange}
            className="peer sr-only"
            {...props}
          />
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-0 rounded-full bg-gray-200 transition-colors duration-200 peer-checked:bg-brand-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600",
              "dark:bg-white/15 dark:peer-checked:bg-brand-600 dark:peer-focus-visible:outline-brand-400",
              className
            )}
          />
          <motion.span
            aria-hidden="true"
            layout
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
            className={cn(
              "pointer-events-none relative inline-block h-[18px] w-[18px] rounded-full bg-white shadow-soft dark:shadow-none",
              checked ? "translate-x-[22px]" : "translate-x-[3px]"
            )}
          />
        </span>
      </label>
    );
  }
);
Switch.displayName = "Switch";

export { Switch };
