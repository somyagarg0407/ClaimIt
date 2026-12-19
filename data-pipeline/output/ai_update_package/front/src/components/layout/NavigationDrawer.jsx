import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  BookOpen,
  CheckCircle2,
  FileText,
  Heart,
  Home,
  HelpCircle,
  LogOut,
  Search,
  Settings,
  User,
  X,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { DrawerItem } from "@/components/ui/DrawerItem";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Button } from "@/components/ui/Button";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ClaimItLogo } from "@/components/shared/ClaimItLogo";
import { useNotifications } from "@/context/NotificationContext";
import { useAuth } from "@/context/AuthContext";

const PRIMARY_ITEMS = [
  { icon: Home,         label: "Home",           to: "/" },
  { icon: Search,       label: "Discover",       to: "/discover" },
  { icon: CheckCircle2, label: "Eligibility",    to: "/eligibility" },
  { icon: ClaimItAiIcon, label: "Ask ClaimIt AI", to: "/ask-claimit" },
  { icon: BookOpen,     label: "How It Works",   to: "/how-it-works" },
];

const ACTIVITY_ITEMS = [
  { icon: Heart,    label: "My Schemes", to: "/my-schemes" },
  { icon: FileText, label: "My Claims",  to: "/my-claims" },
];

const ACCOUNT_ITEMS = [
  { icon: User,     label: "Profile",       to: "/profile" },
  { icon: Bell,     label: "Notifications", to: "/notifications" },
  { icon: Settings, label: "Settings",      to: "/settings" },
];

/**
 * Floating Liquid Glass side navigation drawer triggered by the navbar menu.
 */
function NavigationDrawer({ open, onClose }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { unreadCount } = useNotifications();
  const { user, isAuthenticated, logout } = useAuth();

  useEffect(() => {
    if (!open) return undefined;

    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);

    const scrollY = window.scrollY;
    const body = document.body;
    const previous = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow,
    };

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      body.style.overflow = previous.overflow;
      window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
    };
  }, [open, onClose]);

  const isActive = (to) => {
    if (to === "/my-claims") {
      return (
        location.pathname === "/my-claims" ||
        location.pathname.startsWith("/my-claims/")
      );
    }
    return location.pathname === to;
  };

  function handleLogout() {
    logout();
    onClose();
    navigate("/");
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto fixed inset-0 z-[60] bg-ink/25 backdrop-blur-sm dark:bg-black/60"
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.aside
            key="drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            initial={{ x: "-104%", opacity: 0.9 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "-104%", opacity: 0.9 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto liquid-glass-surface no-scrollbar fixed inset-y-3 left-3 z-[70] flex w-[300px] max-w-[calc(100vw-1.5rem)] flex-col overflow-y-auto rounded-3xl p-5 sm:w-[320px]"
          >
            <div className="mb-3 flex items-center justify-between">
              <Link to="/" onClick={onClose} aria-label="ClaimIt home" className="flex items-center">
                <ClaimItLogo variant="wordmark" h={26} />
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition-colors duration-200 hover:bg-black/[0.05] hover:text-ink dark:text-[#A0A0A0] dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <X className="h-[18px] w-[18px]" strokeWidth={2} />
              </button>
            </div>

            <div className="flex flex-col gap-1 border-t border-gray-900/[0.06] pt-3 dark:border-white/[0.08]">
              {PRIMARY_ITEMS.map((item) => (
                <DrawerItem key={item.to} {...item} active={isActive(item.to)} onClick={onClose} />
              ))}
            </div>

            <div className="mt-4 flex flex-col gap-1 border-t border-gray-900/[0.06] pt-4 dark:border-white/[0.08]">
              <SectionHeading>My Activity</SectionHeading>
              {ACTIVITY_ITEMS.map((item) => (
                <DrawerItem key={item.to} {...item} active={isActive(item.to)} onClick={onClose} />
              ))}
            </div>

            <div className="mt-4 flex flex-col gap-1 border-t border-gray-900/[0.06] pt-4 dark:border-white/[0.08]">
              <SectionHeading>Account</SectionHeading>
              {ACCOUNT_ITEMS.map((item) => (
                <DrawerItem
                  key={item.to}
                  {...item}
                  badge={
                    item.to === "/notifications" && unreadCount > 0
                      ? unreadCount > 9
                        ? "9+"
                        : String(unreadCount)
                      : undefined
                  }
                  active={isActive(item.to)}
                  onClick={onClose}
                />
              ))}
            </div>

            <div className="mt-4 flex flex-col gap-1 border-t border-gray-900/[0.06] pt-4 dark:border-white/[0.08]">
              <DrawerItem
                icon={HelpCircle}
                label="Help"
                to="/help"
                active={isActive("/help")}
                onClick={onClose}
              />
              {isAuthenticated && (
                <DrawerItem
                  icon={LogOut}
                  label="Logout"
                  onClick={handleLogout}
                />
              )}
            </div>

            <div className="liquid-glass-track mt-4 flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
              <span className="text-sm font-medium text-gray-700 dark:text-[#D0D0D0]">Appearance</span>
              <ThemeToggle />
            </div>

            {isAuthenticated ? (
              <div className="mt-3 flex items-center gap-3 border-t border-gray-900/[0.06] pt-4 dark:border-white/[0.08]">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-300">
                  <User className="h-4 w-4" strokeWidth={2} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink dark:text-white">
                    {user?.fullName || "Signed in"}
                  </p>
                  {user?.email && (
                    <p className="truncate text-xs text-gray-500 dark:text-[#8A8A8A]">
                      {user.email}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2 border-t border-gray-900/[0.06] pt-4 dark:border-white/[0.08]">
                <Button as={Link} to="/login" variant="outline" size="sm" onClick={onClose} className="w-full rounded-full">
                  Login
                </Button>
                <Button as={Link} to="/register" size="sm" onClick={onClose} className="w-full rounded-full">
                  Register
                </Button>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export { NavigationDrawer };
