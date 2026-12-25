const FOCUS_REFRESH_COOLDOWN_MS = 15000;

/**
 * Coordinates unread-count and recent-notification fetches with in-flight
 * deduplication and background focus cooldown throttling (PERF-02).
 */
function createNotificationSyncController({
  requestFn,
  onUnreadChange,
  onRecentChange,
  onLoadingRecentChange,
  cooldownMs = FOCUS_REFRESH_COOLDOWN_MS,
  nowFn = () => Date.now(),
}) {
  let unreadCount = 0;
  let lastUnreadSyncAt = 0;
  let inFlightUnread = null;
  let inFlightRecent = null;

  function setUnreadCount(nextValue) {
    const resolved =
      typeof nextValue === "function" ? nextValue(unreadCount) : nextValue;
    unreadCount = Math.max(0, Number(resolved || 0));
    lastUnreadSyncAt = nowFn();
    if (onUnreadChange) onUnreadChange(unreadCount);
    return unreadCount;
  }

  function reset() {
    unreadCount = 0;
    lastUnreadSyncAt = 0;
    inFlightUnread = null;
    inFlightRecent = null;
    if (onUnreadChange) onUnreadChange(0);
    if (onRecentChange) onRecentChange([]);
    if (onLoadingRecentChange) onLoadingRecentChange(false);
  }

  async function refreshUnreadCount(token, { force = false } = {}) {
    if (!token) {
      unreadCount = 0;
      lastUnreadSyncAt = 0;
      if (onUnreadChange) onUnreadChange(0);
      return 0;
    }

    if (inFlightUnread) {
      return inFlightUnread;
    }

    if (inFlightRecent && !force) {
      await inFlightRecent;
      return unreadCount;
    }

    const now = nowFn();
    if (!force && now - lastUnreadSyncAt < cooldownMs) {
      return unreadCount;
    }

    const reqPromise = (async () => {
      try {
        const data = await requestFn("/notifications/unread-count", {
          headers: { Authorization: `Bearer ${token}` },
        });
        return setUnreadCount(Number(data?.unreadCount || 0));
      } catch {
        return unreadCount;
      } finally {
        inFlightUnread = null;
      }
    })();

    inFlightUnread = reqPromise;
    return reqPromise;
  }

  async function refreshRecent(token) {
    if (!token) {
      if (onRecentChange) onRecentChange([]);
      return [];
    }

    if (inFlightRecent) {
      return inFlightRecent;
    }

    const reqPromise = (async () => {
      if (onLoadingRecentChange) onLoadingRecentChange(true);
      try {
        const data = await requestFn("/notifications?limit=5&page=1", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const list = data?.notifications || [];
        if (onRecentChange) onRecentChange(list);
        setUnreadCount(Number(data?.unreadCount || 0));
        return list;
      } catch {
        return [];
      } finally {
        if (onLoadingRecentChange) onLoadingRecentChange(false);
        inFlightRecent = null;
      }
    })();

    inFlightRecent = reqPromise;
    return reqPromise;
  }

  // GET /notifications?limit=5&page=1 returns both recent notifications and unreadCount,
  // avoiding a redundant /notifications/unread-count HTTP request.
  async function refreshNotifications(token) {
    if (!token) {
      reset();
      return [];
    }
    return refreshRecent(token);
  }

  return {
    getUnreadCount: () => unreadCount,
    setUnreadCount,
    reset,
    refreshUnreadCount,
    refreshRecent,
    refreshNotifications,
  };
}

export { FOCUS_REFRESH_COOLDOWN_MS, createNotificationSyncController };
