import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Settings as SettingsIcon,
  Trash2,
} from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AccountTabs } from "@/components/shared/AccountTabs";
import { CategoryChip } from "@/components/shared/CategoryChip";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import {
  CATEGORY_META,
  NOTIFICATION_FILTERS,
  PRIORITY_META,
} from "@/lib/notifications";
import { formatDateTime, formatRelativeDate } from "@/lib/claims";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;

function Notifications() {
  usePageTitle("Notifications");
  const { token, isAuthenticated } = useAuth();
  const { setUnreadCount, refreshRecent } = useNotifications();
  const toast = useToast();
  const navigate = useNavigate();

  const [fetchState, setFetchState] = useState("loading");
  const [notifications, setNotifications] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [activeFilter, setActiveFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalItems: 0,
  });

  const [busyId, setBusyId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (!isAuthenticated && !token) {
      navigate("/login");
    }
  }, [isAuthenticated, token, navigate]);

  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    setFetchState("loading");
    try {
      const params = new URLSearchParams();
      params.set("filter", activeFilter);
      params.set("page", String(page));
      params.set("limit", String(PAGE_SIZE));

      const data = await apiRequest(`/notifications?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      setNotifications(data.notifications || []);
      setTotalCount(Number(data.totalCount || 0));
      setUnreadTotal(Number(data.unreadCount || 0));
      setUnreadCount(Number(data.unreadCount || 0));
      setPagination(
        data.pagination || { currentPage: 1, totalPages: 1, totalItems: 0 }
      );
      setFetchState("ready");
    } catch {
      setFetchState("error");
    }
  }, [token, activeFilter, page, setUnreadCount]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  function handleFilterChange(key) {
    setActiveFilter(key);
    setPage(1);
  }

  async function handleMarkAsRead(item) {
    if (item.isRead) return;
    setBusyId(item._id);
    try {
      const data = await apiRequest(`/notifications/${item._id}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) =>
        prev.map((n) =>
          n._id === item._id
            ? { ...n, isRead: true, readAt: data.notification?.readAt }
            : n
        )
      );
      setUnreadTotal(Number(data.unreadCount || 0));
      setUnreadCount(Number(data.unreadCount || 0));
      refreshRecent();
    } catch (err) {
      toast.error("Could not mark as read", err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleActionClick(item) {
    if (!item.isRead) {
      await handleMarkAsRead(item);
    }
    navigate(item.actionUrl || "/my-claims");
  }

  function requestDeleteNotification(item) {
    setConfirmError("");
    setDeleteConfirm({ mode: "single", item });
  }

  async function handleMarkAllRead() {
    if (unreadTotal === 0) return;
    setBulkBusy(true);
    try {
      await apiRequest("/notifications/read-all", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      setUnreadTotal(0);
      setUnreadCount(0);
      toast.success("All notifications marked as read");
      await fetchNotifications();
      refreshRecent();
    } catch (err) {
      toast.error("Could not mark all read", err.message);
    } finally {
      setBulkBusy(false);
    }
  }

  function requestClearRead() {
    if (readCount === 0) return;
    setConfirmError("");
    setDeleteConfirm({ mode: "bulk", count: readCount });
  }

  async function handleConfirmDeleteAction() {
    if (!deleteConfirm) return;
    setConfirmBusy(true);
    setConfirmError("");

    if (deleteConfirm.mode === "single" && deleteConfirm.item) {
      const item = deleteConfirm.item;
      setBusyId(item._id);
      try {
        const data = await apiRequest(`/notifications/${item._id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        setUnreadTotal(Number(data.unreadCount || 0));
        setUnreadCount(Number(data.unreadCount || 0));
        setDeleteConfirm(null);
        toast.info("Notification deleted");
        await fetchNotifications();
        refreshRecent();
      } catch (err) {
        setConfirmError(err.message || "Could not delete notification.");
        toast.error("Could not delete notification", err.message);
      } finally {
        setBusyId(null);
        setConfirmBusy(false);
      }
      return;
    }

    setBulkBusy(true);
    try {
      const data = await apiRequest("/notifications/clear-read", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setDeleteConfirm(null);
      toast.success(
        "Read notifications cleared",
        `${data.deletedCount || 0} notification${
          data.deletedCount === 1 ? "" : "s"
        } removed.`
      );
      setPage(1);
      await fetchNotifications();
      refreshRecent();
    } catch (err) {
      setConfirmError(err.message || "Could not clear read notifications.");
      toast.error("Could not clear read notifications", err.message);
    } finally {
      setBulkBusy(false);
      setConfirmBusy(false);
    }
  }

  const readCount = Math.max(0, totalCount - unreadTotal);

  return (
    <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
      <Container className="flex flex-col gap-8">
        {/* Header */}
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
          <Badge variant="soft">
            <Bell className="h-3.5 w-3.5" />
            Notification Centre
          </Badge>
          <h1 className="text-balance text-display-sm font-bold text-ink dark:text-white sm:text-display-md">
            Notifications
          </h1>
          <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
            Stay informed about your government scheme applications and never miss an important step.
          </p>
        </div>

        <AccountTabs />

        {/* Summary & Bulk Actions Bar */}
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex flex-col">
              <span className="tabular-mono text-xl font-bold text-ink dark:text-white">
                {totalCount}
              </span>
              <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
                Total Notifications
              </span>
            </div>
            <div className="h-8 w-px bg-gray-100 dark:bg-white/[0.06]" />
            <div className="flex flex-col">
              <span className="tabular-mono text-xl font-bold text-brand-700 dark:text-brand-400">
                {unreadTotal}
              </span>
              <span className="text-xs font-medium text-gray-500 dark:text-[#8A8A8A]">
                Unread
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={bulkBusy || unreadTotal === 0}
              onClick={handleMarkAllRead}
            >
              <CheckCheck className="h-4 w-4" />
              Mark all as read
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy || readCount === 0}
              onClick={requestClearRead}
            >
              <Trash2 className="h-4 w-4" />
              Clear read
            </Button>

            <Button as={Link} to="/settings" variant="ghost" size="sm">
              <SettingsIcon className="h-4 w-4" />
              Preferences
            </Button>
          </div>
        </Card>

        {/* Filter Chips */}
        <div className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6 sm:mx-0 sm:flex-wrap sm:px-0">
          {NOTIFICATION_FILTERS.map((f) => {
            const catMeta = CATEGORY_META[f.key];
            return (
              <CategoryChip
                key={f.key}
                label={f.label}
                icon={catMeta?.icon}
                active={activeFilter === f.key}
                onClick={() => handleFilterChange(f.key)}
              />
            );
          })}
        </div>

        {/* Loading */}
        {fetchState === "loading" && <NotificationsSkeleton />}

        {/* Error */}
        {fetchState === "error" && (
          <EmptyState
            icon={AlertTriangle}
            title="Couldn't load notifications"
            description="Something went wrong while fetching your notifications. Please try again."
            actionLabel="Retry"
            onAction={fetchNotifications}
          />
        )}

        {/* Empty State */}
        {fetchState === "ready" && notifications.length === 0 && (
          <EmptyState
            icon={CheckCheck}
            title={
              activeFilter === "all"
                ? "You're all caught up"
                : "No notifications match this filter"
            }
            description={
              activeFilter === "all"
                ? "Start tracking a government scheme in My Claims to receive document reminders, status alerts, and deadline notifications."
                : "Try selecting another filter or viewing all notifications."
            }
            actionLabel={
              activeFilter === "all" ? "Go to My Claims" : "Show all notifications"
            }
            onAction={
              activeFilter === "all"
                ? () => navigate("/my-claims")
                : () => handleFilterChange("all")
            }
          />
        )}

        {/* Notification List */}
        {fetchState === "ready" && notifications.length > 0 && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-4">
              {notifications.map((item) => {
                const catMeta =
                  CATEGORY_META[item.category] ||
                  CATEGORY_META["Application Updates"];
                const CatIcon = catMeta.icon;
                const priorityMeta =
                  PRIORITY_META[item.priority] || PRIORITY_META.Medium;
                const isBusy = busyId === item._id;

                return (
                  <Card
                    key={item._id}
                    className={cn(
                      "flex flex-col gap-4 p-5 transition-colors sm:p-6",
                      !item.isRead &&
                        "border-brand-200 bg-brand-25/35 dark:border-brand-600/30 dark:bg-brand-600/[0.07]"
                    )}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                          <CatIcon className="h-5 w-5" strokeWidth={2} />
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {!item.isRead && (
                              <span
                                aria-label="Unread notification"
                                className="h-2 w-2 rounded-full bg-brand-700 dark:bg-brand-400"
                              />
                            )}
                            <h2 className="font-display text-base font-semibold text-ink dark:text-white">
                              {item.title}
                            </h2>
                            <Badge variant={catMeta.badgeVariant} size="sm">
                              {item.category}
                            </Badge>
                            <span
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                                priorityMeta.className
                              )}
                            >
                              {priorityMeta.label} Priority
                            </span>
                          </div>

                          <p className="text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                            {item.message}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-gray-400 dark:text-[#8A8A8A]">
                            {item.scheme?.name && (
                              <span className="font-medium text-gray-600 dark:text-[#B5B5B5]">
                                Scheme: {item.scheme.name}
                              </span>
                            )}
                            <time
                              title={formatDateTime(item.createdAt)}
                              dateTime={item.createdAt}
                            >
                              {formatRelativeDate(item.createdAt)} ·{" "}
                              {formatDateTime(item.createdAt)}
                            </time>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant={item.isRead ? "secondary" : "primary"}
                          onClick={() => handleActionClick(item)}
                          disabled={isBusy}
                        >
                          {item.actionLabel || "View Application"}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>

                        {!item.isRead && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            onClick={() => handleMarkAsRead(item)}
                            title="Mark as read"
                          >
                            <Check className="h-4 w-4" />
                            Mark read
                          </Button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => requestDeleteNotification(item)}
                          aria-label="Delete notification"
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 transition-colors hover:bg-gray-100 hover:text-ink dark:text-[#8A8A8A] dark:hover:bg-white/[0.06] dark:hover:text-white"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={2} />
                        </button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>

            <Pagination
              page={pagination.currentPage}
              totalPages={pagination.totalPages}
              onChange={(p) => setPage(p)}
            />
          </div>
        )}
      </Container>

      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        onClose={() => {
          setConfirmError("");
          setDeleteConfirm(null);
        }}
        onConfirm={handleConfirmDeleteAction}
        title={
          deleteConfirm?.mode === "bulk"
            ? `Clear ${deleteConfirm.count} read notification${
                deleteConfirm.count === 1 ? "" : "s"
              }?`
            : "Delete notification?"
        }
        description={
          deleteConfirm?.mode === "bulk"
            ? `This will permanently delete ${deleteConfirm.count} read notification${
                deleteConfirm.count === 1 ? "" : "s"
              }. Unread notifications will stay in your inbox.`
            : "This notification will be permanently removed from your inbox."
        }
        itemLabel={
          deleteConfirm?.mode === "single"
            ? deleteConfirm.item?.title || "Notification"
            : undefined
        }
        confirmLabel={
          deleteConfirm?.mode === "bulk"
            ? `Clear ${deleteConfirm.count} Read`
            : "Delete Notification"
        }
        loadingLabel={
          deleteConfirm?.mode === "bulk" ? "Clearing..." : "Deleting..."
        }
        loading={confirmBusy}
        error={confirmError}
      />
    </Section>
  );
}

function NotificationsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="flex flex-col gap-3 p-6">
          <div className="flex items-start gap-3.5">
            <div className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-4 w-56 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
              <div className="h-3.5 w-full animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
              <div className="h-3 w-40 animate-pulse rounded-full bg-gray-100 dark:bg-white/[0.06]" />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

export default Notifications;
