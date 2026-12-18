import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/lib/utils";

/**
 * Sun/moon pill toggle for the Navbar & Side Navigation Drawer.
 */
function ThemeToggle({ className }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={toggleTheme}
      className={cn(
        "liquid-glass-track relative flex h-8 w-[3.25rem] shrink-0 cursor-pointer items-center rounded-full p-0.5",
        "transition-colors duration-200 ease-out",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400",
        className
      )}
    >
      {/* Sliding thumb */}
      <span
        aria-hidden="true"
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full shadow-soft",
          "transition-transform duration-200 ease-out",
          isDark
            ? "translate-x-[1.375rem] border border-white/20 bg-[#1B1D22] text-[#E8E8E8]"
            : "translate-x-0 border border-white bg-white text-amber-500"
        )}
      >
        {isDark ? (
          <Moon className="h-3.5 w-3.5" strokeWidth={2} />
        ) : (
          <Sun className="h-3.5 w-3.5" strokeWidth={2} />
        )}
      </span>
    </button>
  );
}

export { ThemeToggle };
