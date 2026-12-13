const express = require("express");
const router = express.Router();
const protect = require("../middlewares/auth.middleware");

const {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  clearReadNotifications,
  deleteNotification,
} = require("../controllers/notification.controller");

router.get("/", protect, getNotifications);
router.get("/unread-count", protect, getUnreadCount);
router.patch("/read-all", protect, markAllAsRead);
router.delete("/clear-read", protect, clearReadNotifications);
router.patch("/:notificationId/read", protect, markAsRead);
router.delete("/:notificationId", protect, deleteNotification);

module.exports = router;
