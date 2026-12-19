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
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="pointer-events-auto fixed inset-0 z-[60] bg-[#102624]/20 backdrop-blur-[6px] dark:bg-black/65"
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.aside
            key="drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            initial={{ x: "-106%", opacity: 0.85, scale: 0.99 }}
            animate={{ x: 0, opacity: 1, scale: 1 }}
            exit={{ x: "-106%", opacity: 0.85, scale: 0.99 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto liquid-glass-surface no-scrollbar fixed inset-y-3 left-3 z-[70] flex w-[304px] max-w-[calc(100vw-1.5rem)] flex-col overflow-y-auto rounded-[28px] p-5 sm:w-[324px]"
          >
            <div className="mb-3.5 flex items-center justify-between px-1">
              <Link to="/" onClick={onClose} aria-label="ClaimIt home" className="flex items-center">
                <ClaimItLogo variant="wordmark" h={26} />
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-transparent text-gray-500 transition-all duration-200 hover:border-brand-800/10 hover:bg-white/60 hover:text-ink dark:text-[#A0A0A0] dark:hover:border-white/[0.1] dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <X className="h-[17px] w-[17px]" strokeWidth={2} />
              </button>
            </div>

            <div className="flex flex-col gap-1 border-t border-brand-800/[0.08] pt-3.5 dark:border-white/[0.08]">
              {PRIMARY_ITEMS.map((item) => (
                <DrawerItem key={item.to} {...item} active={isActive(item.to)} onClick={onClose} />
              ))}
            </div>

            <div className="mt-4 flex flex-col gap-1 border-t border-brand-800/[0.08] pt-4 dark:border-white/[0.08]">
              <SectionHeading>My Activity</SectionHeading>
              {ACTIVITY_ITEMS.map((item) => (
                <DrawerItem key={item.to} {...item} active={isActive(item.to)} onClick={onClose} />
              ))}
            </div>

            <div className="mt-4 flex flex-col gap-1 border-t border-brand-800/[0.08] pt-4 dark:border-white/[0.08]">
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

            <div className="mt-4 flex flex-col gap-1 border-t border-brand-800/[0.08] pt-4 dark:border-white/[0.08]">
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
              <div className="mt-3 flex items-center gap-3 rounded-2xl border border-brand-800/[0.08] bg-white/55 px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-white/[0.08] dark:bg-white/[0.03] dark:shadow-none">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-brand-600/15 bg-brand-50/90 text-brand-700 dark:border-brand-400/20 dark:bg-brand-600/15 dark:text-brand-300">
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
              <div className="mt-3 flex flex-col gap-2 border-t border-brand-800/[0.08] pt-4 dark:border-white/[0.08]">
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
