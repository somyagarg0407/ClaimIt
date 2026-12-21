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
          className="absolute right-0 z-50 mt-3 w-[min(22.5rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-[#DDD5CA] bg-[#FFFEFC] shadow-[0_18px_44px_-12px_rgba(23,100,95,0.22),0_4px_14px_-2px_rgba(0,0,0,0.08)] sm:w-96 sm:rounded-3xl dark:border-white/[0.15] dark:bg-[#111418] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.90),0_0_0_1px_rgba(255,255,255,0.06)]"
        >
          <div className="flex items-center justify-between border-b border-[#E5DDD2] bg-[#F7F3ED] px-4 py-3.5 dark:border-white/[0.09] dark:bg-[#171B21]">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-ink dark:text-white">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="tabular-mono rounded-full border border-brand-600/15 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-800 dark:border-brand-400/25 dark:bg-brand-600/20 dark:text-brand-300">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline dark:text-brand-400 dark:hover:text-brand-300"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="claimit-scrollbar max-h-[min(20rem,62vh)] divide-y divide-[#EDE7DE] overflow-y-auto overscroll-contain bg-[#FFFEFC] dark:divide-white/[0.07] dark:bg-[#111418]">
            {loadingRecent && recentNotifications.length === 0 ? (
              <div className="flex flex-col gap-3 p-4">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-[#EAE3DA] dark:bg-white/[0.08]" />
                    <div className="flex flex-1 flex-col gap-1.5">
                      <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-[#EAE3DA] dark:bg-white/[0.08]" />
                      <div className="h-3 w-full animate-pulse rounded-full bg-[#EAE3DA] dark:bg-white/[0.08]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentNotifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink dark:text-white">
                  No notifications yet
                </p>
                <p className="mt-1 text-xs text-gray-600 dark:text-[#A8A8A8]">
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
                      "flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400",
                      !item.isRead
                        ? "bg-[#F1F7F6] hover:bg-[#E7F1EF] dark:bg-[#152424] dark:hover:bg-[#1A2D2C]"
                        : "bg-[#FFFEFC] hover:bg-[#F7F3ED] dark:bg-[#111418] dark:hover:bg-white/[0.05]"
                    )}
                  >
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-600/15 bg-brand-50 text-brand-700 dark:border-brand-400/20 dark:bg-brand-600/20 dark:text-brand-300">
                      <CatIcon className="h-4 w-4" strokeWidth={2} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold leading-snug text-ink dark:text-white line-clamp-1">
                          {item.title}
                        </p>
                        {!item.isRead && (
                          <span
                            aria-label="Unread"
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-700 ring-2 ring-brand-100 dark:bg-brand-400 dark:ring-brand-900/50"
                          />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-gray-600 dark:text-[#C8C8C8] line-clamp-2">
                        {item.message}
                      </p>
                      <span className="mt-1.5 block text-[11px] font-medium text-gray-500 dark:text-[#989898]">
                        {formatRelativeDate(item.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-[#E5DDD2] bg-[#F7F3ED] px-4 py-3 dark:border-white/[0.09] dark:bg-[#171B21]">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-900 hover:underline dark:text-brand-400 dark:hover:text-brand-300"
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
