const mongoose = require("mongoose");
const Notification = require("../models/Notification.model");
const {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
} = require("../constants/notification.constants");
const { forwardUnexpectedError } = require("../middlewares/errorHandler.middleware");

const getNotifications = async (req, res, next) => {
  const userId = req.user._id;

  try {
    const {
      filter = "all",
      category,
      priority,
      page = 1,
      limit = 10,
    } = req.query;

    const pageNumber = Math.max(1, Number(page) || 1);
    const limitNumber = Math.min(50, Math.max(1, Number(limit) || 10));
    const skip = (pageNumber - 1) * limitNumber;

    const query = { user: userId, isDeleted: { $ne: true } };

    if (filter === "unread") {
      query.isRead = false;
    } else if (filter === "read") {
      query.isRead = true;
    } else if (
      filter &&
      filter !== "all" &&
      NOTIFICATION_CATEGORIES.includes(filter)
    ) {
      query.category = filter;
    }

    if (category && NOTIFICATION_CATEGORIES.includes(category)) {
      query.category = category;
    }

    if (priority && NOTIFICATION_PRIORITIES.includes(priority)) {
      query.priority = priority;
    }

    const [totalItems, totalCount, unreadCount, notifications] = await Promise.all([
      Notification.countDocuments(query),
      Notification.countDocuments({ user: userId, isDeleted: { $ne: true } }),
      Notification.countDocuments({ user: userId, isRead: false, isDeleted: { $ne: true } }),
      Notification.find(query)
        .populate("scheme", "name")
        .populate("claim", "status")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitNumber)
        .lean(),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalItems / limitNumber));

    return res.status(200).json({
      success: true,
      notifications,
      unreadCount,
      totalCount,
      pagination: {
        currentPage: pageNumber,
        totalPages,
        totalItems,
        limit: limitNumber,
      },
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const getUnreadCount = async (req, res, next) => {
  const userId = req.user._id;

  try {
    const unreadCount = await Notification.countDocuments({
      user: userId,
      isRead: false,
      isDeleted: { $ne: true },
    });

    return res.status(200).json({
      success: true,
      unreadCount,
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const markAsRead = async (req, res, next) => {
  const { notificationId } = req.params;
  const userId = req.user._id;

  try {
    if (!mongoose.isValidObjectId(notificationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
    }

    const notification = await Notification.findById(notificationId);
    if (!notification || notification.isDeleted) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    if (String(notification.user) !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to access this notification.",
      });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await notification.save();
    }

    const unreadCount = await Notification.countDocuments({
      user: userId,
      isRead: false,
      isDeleted: { $ne: true },
    });

    return res.status(200).json({
      success: true,
      message: "Notification marked as read.",
      notification,
      unreadCount,
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const markAllAsRead = async (req, res, next) => {
  const userId = req.user._id;

  try {
    const result = await Notification.updateMany(
      { user: userId, isRead: false, isDeleted: { $ne: true } },
      { $set: { isRead: true, readAt: new Date() } }
    );

    return res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
      modifiedCount: result.modifiedCount || 0,
      unreadCount: 0,
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const clearReadNotifications = async (req, res, next) => {
  const userId = req.user._id;

  try {
    const now = new Date();
    const result = await Notification.updateMany(
      {
        user: userId,
        isRead: true,
        isDeleted: { $ne: true },
      },
      { $set: { isDeleted: true, deletedAt: now } }
    );

    const unreadCount = await Notification.countDocuments({
      user: userId,
      isRead: false,
      isDeleted: { $ne: true },
    });

    return res.status(200).json({
      success: true,
      message: "Read notifications cleared.",
      deletedCount: result.modifiedCount || 0,
      unreadCount,
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const deleteNotification = async (req, res, next) => {
  const { notificationId } = req.params;
  const userId = req.user._id;

  try {
    if (!mongoose.isValidObjectId(notificationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
    }

    const notification = await Notification.findById(notificationId);
    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    if (String(notification.user) !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to delete this notification.",
      });
    }

    notification.isDeleted = true;
    notification.deletedAt = new Date();
    await notification.save();

    const unreadCount = await Notification.countDocuments({
      user: userId,
      isRead: false,
      isDeleted: { $ne: true },
    });

    return res.status(200).json({
      success: true,
      message: "Notification deleted.",
      unreadCount,
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

module.exports = {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  clearReadNotifications,
  deleteNotification,
};
