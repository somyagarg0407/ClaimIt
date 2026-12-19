import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

/**
 * A single row inside the Liquid Glass side navigation drawer.
 * Active state renders inside an elevated glass pill matching the navbar.
 */
function DrawerItem({ icon: Icon, label, to, active = false, disabled = false, badge, onClick }) {
  const content = (
    <>
      <Icon
        className={cn(
          "h-[18px] w-[18px] shrink-0 transition-colors",
          active && "text-brand-700 dark:text-brand-300"
        )}
        strokeWidth={2}
      />
      <span className="truncate">{label}</span>
      {badge && (
        <span
          className={cn(
            "ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            active
              ? "bg-brand-600/15 text-brand-800 dark:bg-brand-400/20 dark:text-brand-200"
              : "bg-gray-900/[0.05] text-gray-500 dark:bg-white/[0.08] dark:text-[#A0A0A0]"
          )}
        >
          {badge}
        </span>
      )}
    </>
  );

  if (disabled) {
    return (
      <span
        aria-disabled="true"
        className="flex cursor-not-allowed items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-gray-300 dark:text-white/20"
      >
        {content}
      </span>
    );
  }

  const itemClass = cn(
    "flex w-full items-center gap-3 rounded-full px-3.5 py-2.5 text-left text-sm font-medium transition-all duration-200 ease-out",
    active
      ? "liquid-glass-pill-active text-brand-800 font-semibold dark:text-white"
      : "border border-transparent text-gray-600 hover:border-brand-800/[0.08] hover:bg-white/60 hover:text-ink dark:text-[#B5B5B5] dark:hover:border-white/[0.08] dark:hover:bg-white/[0.06] dark:hover:text-white"
  );

  if (!to) {
    return (
      <button type="button" onClick={onClick} className={itemClass}>
        {content}
      </button>
    );
  }

  return (
    <Link
      to={to}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={itemClass}
    >
      {content}
    </Link>
  );
}

export { DrawerItem };
