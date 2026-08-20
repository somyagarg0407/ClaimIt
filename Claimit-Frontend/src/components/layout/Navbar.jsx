import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, LogOut, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NavigationDrawer } from "@/components/layout/NavigationDrawer";
import { ClaimItLogo } from "@/components/shared/ClaimItLogo";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Discover", href: "/discover" },
  { label: "Eligibility", href: "/eligibility" },
  { label: "How It Works", href: "/#how-it-works" },
  { label: "Help", href: "/help" },
];

function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const { user, isAuthenticated, logout } = useAuth();

  // Stable reference — an inline arrow here would be recreated on every
  // Navbar render (e.g. the scroll listener below toggling `scrolled`),
  // which fed a new `onClose` into NavigationDrawer's effect dependency
  // array on every such render and tore down/rebuilt its scroll-lock
  // mid-flight, corrupting the captured scroll position.
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the drawer automatically on route changes (e.g. back/forward nav).
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  function isActive(href) {
    if (href === "/#how-it-works") {
      return location.pathname === "/" && location.hash === "#how-it-works";
    }

    return location.pathname === href;
  }

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-all duration-300",
        scrolled
          ? "border-b border-gray-100 bg-white/80 backdrop-blur-md dark:border-white/[0.06] dark:bg-[#0A0A0A]/80"
          : "border-b border-transparent bg-white dark:bg-[#0A0A0A]"
      )}
    >
      <Container className="flex h-[72px] items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={() => setDrawerOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition-colors duration-200 hover:bg-gray-50 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <Menu className="h-5 w-5" strokeWidth={2} />
          </button>

          <Link
            to="/"
            className="flex items-center"
            aria-label="ClaimIt home"
          >
            <ClaimItLogo variant="wordmark" h={28} />
          </Link>
        </div>

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.label}
              to={link.href}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={cn(
                "rounded-lg px-4 py-2 text-sm font-medium transition-colors duration-200",
                isActive(link.href)
                  ? "bg-brand-50 text-brand-800 dark:bg-brand-600/10 dark:text-brand-400"
                  : "text-gray-600 hover:bg-gray-50 hover:text-ink dark:text-[#B5B5B5] dark:hover:bg-white/[0.06] dark:hover:text-white"
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-1 lg:flex">
          <Link
            to="/discover"
            aria-label="Search schemes"
            className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition-colors duration-200 hover:bg-gray-50 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <Search className="h-[18px] w-[18px]" strokeWidth={2} />
          </Link>

          <Link
            to="/notifications"
            aria-label="Notifications"
            className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition-colors duration-200 hover:bg-gray-50 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <Bell className="h-[18px] w-[18px]" strokeWidth={2} />
          </Link>

          <ThemeToggle className="mx-1" />

          <div className="mx-1 h-5 w-px bg-gray-200 dark:bg-white/10" />

          {isAuthenticated ? (
            <>
              <span className="max-w-[120px] truncate px-2 text-sm font-medium text-gray-700 dark:text-[#B5B5B5]">
                {user?.fullName || "User"}
              </span>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4" />
                Logout
              </Button>
            </>
          ) : (
            <>
              <Button as={Link} to="/login" variant="ghost" size="sm">
                Login
              </Button>

              <Button as={Link} to="/register" variant="outline" size="sm">
                Register
              </Button>
            </>
          )}

          <Button
            as={Link}
            to="/eligibility"
            size="sm"
            className="ml-1"
          >
            Check Eligibility
          </Button>
        </div>
      </Container>

      <NavigationDrawer open={drawerOpen} onClose={closeDrawer} />
    </header>
  );
}

export { Navbar };