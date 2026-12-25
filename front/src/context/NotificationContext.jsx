import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import { createNotificationSyncController } from "@/lib/notificationHelpers";

const NotificationContext = createContext(null);

function NotificationProvider({ children }) {
  const { token, isAuthenticated } = useAuth();
  const [unreadCount, setUnreadCountState] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [loadingRecent, setLoadingRecent] = useState(false);

  const syncController = useMemo(
    () =>
      createNotificationSyncController({
        requestFn: apiRequest,
        onUnreadChange: setUnreadCountState,
        onRecentChange: setRecentNotifications,
        onLoadingRecentChange: setLoadingRecent,
      }),
    []
  );

  const setUnreadCount = useCallback(
    (nextValue) => syncController.setUnreadCount(nextValue),
    [syncController]
  );

  const refreshUnreadCount = useCallback(
    (opts) => syncController.refreshUnreadCount(token, opts),
    [syncController, token]
  );

  const refreshRecent = useCallback(
    () => syncController.refreshRecent(token),
    [syncController, token]
  );

  const refreshNotifications = useCallback(
    () => syncController.refreshNotifications(token),
    [syncController, token]
  );

  useEffect(() => {
    if (isAuthenticated && token) {
      refreshUnreadCount({ force: true });
    } else {
      syncController.reset();
    }
  }, [isAuthenticated, token, refreshUnreadCount, syncController]);

  // Refresh unread count when window regains focus (throttled & deduplicated)
  useEffect(() => {
    if (!token) return undefined;
    function onFocus() {
      refreshUnreadCount();
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [token, refreshUnreadCount]);

  const markAsRead = useCallback(
    async (notificationId) => {
      if (!token || !notificationId) return null;
      const data = await apiRequest(`/notifications/${notificationId}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      setUnreadCount(Number(data.unreadCount || 0));
      setRecentNotifications((prev) =>
        prev.map((item) =>
          item._id === notificationId
            ? { ...item, isRead: true, readAt: data.notification?.readAt || new Date().toISOString() }
            : item
        )
      );
      return data;
    },
    [token, setUnreadCount]
  );

  const markAllAsRead = useCallback(async () => {
    if (!token) return null;
    const data = await apiRequest("/notifications/read-all", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    });
    setUnreadCount(0);
    setRecentNotifications((prev) =>
      prev.map((item) => ({ ...item, isRead: true }))
    );
    return data;
  }, [token, setUnreadCount]);

  const value = useMemo(
    () => ({
      unreadCount,
      setUnreadCount,
      recentNotifications,
      loadingRecent,
      refreshUnreadCount,
      refreshRecent,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
    }),
    [
      unreadCount,
      setUnreadCount,
      recentNotifications,
      loadingRecent,
      refreshUnreadCount,
      refreshRecent,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotifications must be used inside NotificationProvider.");
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export { NotificationProvider, useNotifications };
