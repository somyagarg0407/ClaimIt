import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Bell, CheckCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { CATEGORY_META } from "@/lib/notifications";
import { formatRelativeDate } from "@/lib/claims";
import { cn } from "@/lib/utils";

function NotificationBell() {
  const { isAuthenticated } = useAuth();
  const {
    unreadCount,
    recentNotifications,
    loadingRecent,
    refreshRecent,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;

    function handleKeyDown(e) {
      if (e.key === "Escape") setOpen(false);
    }

    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  function handleToggle() {
    if (!isAuthenticated) {
      navigate("/notifications");
      return;
    }

    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      refreshRecent();
    }
  }

  async function handleNotificationClick(item) {
    setOpen(false);
    if (!item.isRead) {
      try {
        await markAsRead(item._id);
      } catch {
        // Ignore read error when navigating
      }
    }
    navigate(item.actionUrl || "/my-claims");
  }

  async function handleMarkAllRead() {
    try {
      await markAllAsRead();
    } catch {
      // Handled silently in dropdown
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "relative flex h-9 w-9 items-center justify-center rounded-full text-gray-600 transition-colors duration-200 hover:bg-black/[0.04] hover:text-ink dark:text-[#B5B5B5] dark:hover:bg-white/[0.08] dark:hover:text-white",
          open && "liquid-glass-pill-active text-brand-700 dark:text-white"
        )}
      >
        <Bell className="h-[17px] w-[17px]" strokeWidth={2} />
        {isAuthenticated && unreadCount > 0 && (
          <span className="tabular-mono absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-800 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:bg-brand-500 dark:ring-[#121316]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Recent notifications"
          className="liquid-glass-surface absolute right-0 mt-3 w-80 overflow-hidden rounded-3xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-gray-900/[0.06] px-4 py-3 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-ink dark:text-white">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="tabular-mono rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-600/20 dark:text-brand-300">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-gray-100 overflow-y-auto dark:divide-white/[0.06]">
            {loadingRecent && recentNotifications.length === 0 ? (
              <div className="flex flex-col gap-3 p-4">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <div className="h-8 w-8 shrink-0 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" />
                    <div className="flex flex-1 flex-col gap-1.5">
                      <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
                      <div className="h-3 w-full animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentNotifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink dark:text-white">
                  No notifications yet
                </p>
                <p className="mt-1 text-xs text-gray-500 dark:text-[#8A8A8A]">
                  Updates from your tracked applications will appear here.
                </p>
              </div>
            ) : (
              recentNotifications.map((item) => {
                const catMeta =
                  CATEGORY_META[item.category] ||
                  CATEGORY_META["Application Updates"];
                const CatIcon = catMeta.icon;

                return (
                  <button
                    key={item._id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleNotificationClick(item)}
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50/80 dark:hover:bg-white/[0.04]",
                      !item.isRead && "bg-brand-25/50 dark:bg-brand-600/10"
                    )}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                      <CatIcon className="h-4 w-4" strokeWidth={2} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-ink dark:text-white line-clamp-1">
                          {item.title}
                        </p>
                        {!item.isRead && (
                          <span
                            aria-label="Unread"
                            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-700 dark:bg-brand-400"
                          />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-[#B5B5B5] line-clamp-2">
                        {item.message}
                      </p>
                      <span className="mt-1 block text-[11px] font-medium text-gray-400 dark:text-[#8A8A8A]">
                        {formatRelativeDate(item.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-gray-900/[0.06] bg-black/[0.02] px-4 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400"
            >
              View all notifications
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export { NotificationBell };
