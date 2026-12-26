import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { m } from "framer-motion";
import { LogOut, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NavigationDrawer } from "@/components/layout/NavigationDrawer";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { ClaimItLogo } from "@/components/shared/ClaimItLogo";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Discover", href: "/discover" },
  { label: "Eligibility", href: "/eligibility" },
  { label: "Ask ClaimIt AI", href: "/ask-claimit" },
  { label: "My Claims", href: "/my-claims" },
  { label: "Help", href: "/help" },
];

function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const { user, isAuthenticated, logout } = useAuth();

  // Stable reference so scroll re-renders do not re-trigger drawer scroll-lock.
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  function isActive(href) {
    if (href === "/my-claims") {
      return (
        location.pathname === "/my-claims" ||
        location.pathname.startsWith("/my-claims/")
      );
    }
    return location.pathname === href;
  }

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <>
      <header className="pointer-events-none sticky top-0 z-50 w-full px-3 pt-3 pb-1 sm:px-6">
        <Container className="px-0">
          <div
            className={cn(
              "pointer-events-auto liquid-glass-bar flex h-[62px] items-center justify-between gap-1.5 rounded-full px-2 transition-[background-color,border-color,box-shadow] duration-300 sm:px-3 xl:gap-2 xl:px-3.5",
              scrolled && "liquid-glass-bar-scrolled"
            )}
          >
          {/* Left: Drawer Trigger + Logo */}
          <div className="flex shrink-0 items-center gap-1.5 xl:gap-2">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setDrawerOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-gray-600 transition-colors duration-200 hover:bg-black/[0.04] hover:text-ink dark:text-[#B5B5B5] dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <Menu className="h-5 w-5" strokeWidth={2} />
            </button>

            <Link
              to="/"
              className="flex shrink-0 items-center pr-0.5 xl:pr-1"
              aria-label="ClaimIt home"
            >
              <ClaimItLogo variant="wordmark" h={26} />
            </Link>
          </div>

          {/* Center: Recessed Liquid Glass Navigation Track */}
          <nav
            aria-label="Main navigation"
            className="liquid-glass-track hidden shrink-0 items-center gap-0.5 rounded-full p-1 lg:flex xl:gap-1"
          >
            {NAV_LINKS.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.label}
                  to={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative whitespace-nowrap rounded-full px-1.5 py-1.5 text-xs font-medium transition-colors duration-200 xl:px-3.5 xl:text-sm",
                    active
                      ? "text-brand-800 dark:text-white"
                      : "text-gray-600 hover:text-ink dark:text-[#B5B5B5] dark:hover:text-white"
                  )}
                >
                  {active && (
                    <m.span
                      layoutId="navbar-liquid-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      aria-hidden="true"
                      className="liquid-glass-pill-active absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10">{link.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Actions & Account */}
          <div className="hidden shrink-0 items-center gap-0.5 lg:flex xl:gap-1">
            <Link
              to="/discover"
              aria-label="Search schemes"
              className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-colors duration-200 hover:bg-black/[0.04] hover:text-ink dark:text-[#B5B5B5] dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <Search className="h-[17px] w-[17px]" strokeWidth={2} />
            </Link>

            <NotificationBell />

            <ThemeToggle className="mx-0.5 xl:mx-1" />

            <div className="mx-0.5 h-5 w-px bg-gray-900/10 xl:mx-1 dark:bg-white/10" />

            {isAuthenticated ? (
              <>
                <span className="hidden max-w-[124px] truncate px-2 text-sm font-medium text-gray-700 xl:inline-block dark:text-[#D4D4D4]">
                  {user?.fullName || "User"}
                </span>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  className="rounded-full px-2 text-xs xl:px-3.5 xl:text-sm"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </Button>
              </>
            ) : (
              <>
                <Button as={Link} to="/login" variant="ghost" size="sm" className="rounded-full px-2 text-xs xl:px-4 xl:text-sm">
                  Login
                </Button>

                <Button as={Link} to="/register" variant="outline" size="sm" className="rounded-full px-2.5 text-xs xl:px-4 xl:text-sm">
                  Register
                </Button>
              </>
            )}
          </div>
        </div>
      </Container>
    </header>

    <NavigationDrawer open={drawerOpen} onClose={closeDrawer} />
  </>
  );
}

export { Navbar };
