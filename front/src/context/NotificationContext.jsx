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

const NotificationContext = createContext(null);

function NotificationProvider({ children }) {
  const { token, isAuthenticated } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [loadingRecent, setLoadingRecent] = useState(false);

  const refreshUnreadCount = useCallback(async () => {
    if (!token) {
      setUnreadCount(0);
      return 0;
    }

    try {
      const data = await apiRequest("/notifications/unread-count", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const count = Number(data.unreadCount || 0);
      setUnreadCount(count);
      return count;
    } catch {
      return unreadCount;
    }
  }, [token, unreadCount]);

  const refreshRecent = useCallback(async () => {
    if (!token) {
      setRecentNotifications([]);
      return [];
    }

    setLoadingRecent(true);
    try {
      const data = await apiRequest("/notifications?limit=5&page=1", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setRecentNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
      return data.notifications || [];
    } catch {
      return [];
    } finally {
      setLoadingRecent(false);
    }
  }, [token]);

  const refreshNotifications = useCallback(async () => {
    if (!token) {
      setUnreadCount(0);
      setRecentNotifications([]);
      return;
    }
    await Promise.all([refreshUnreadCount(), refreshRecent()]);
  }, [token, refreshUnreadCount, refreshRecent]);

  useEffect(() => {
    if (isAuthenticated && token) {
      refreshUnreadCount();
    } else {
      setUnreadCount(0);
      setRecentNotifications([]);
    }
  }, [isAuthenticated, token, refreshUnreadCount]);

  // Refresh unread count when window regains focus (lightweight, no aggressive polling)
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
    [token]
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
  }, [token]);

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
