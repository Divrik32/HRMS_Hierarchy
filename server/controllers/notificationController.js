
import mongoose from "mongoose";
import Notification from "../models/Notification.js";

export const getMyNotifications = async (req, res) => {
  try {
    const employeeId = req.user?.id;
    const companyId = req.user?.companyId;

    if (!employeeId || !companyId) {
      return res.status(400).json({
        success: false,
        message: "Employee or company information is missing.",
      });
    }

    const now = new Date();
    const reminderInterval = 15 * 60 * 1000;
    const reminderCutoff = new Date(now.getTime() - reminderInterval);

    const pendingNotifications = await Notification.find({
      employeeId,
      companyId,
      dueDate: { $lte: now },
      isAcknowledged: { $ne: true },
    })
      .sort({ createdAt: -1 })
      .limit(50);

    const notifications = [];

    for (const notification of pendingNotifications) {
      const shouldRemind =
        !notification.lastReminderAt ||
        notification.lastReminderAt <= reminderCutoff;

      if (shouldRemind) {
        const updatedNotification =
          await Notification.findOneAndUpdate(
            {
              _id: notification._id,
              employeeId,
              companyId,
              isAcknowledged: { $ne: true },
              $or: [
                { lastReminderAt: null },
                { lastReminderAt: { $exists: false } },
                { lastReminderAt: { $lte: reminderCutoff } },
              ],
            },
            {
              $set: {
                lastReminderAt: now,
              },
            },
            {
              new: true,
            }
          );

        if (updatedNotification) {
          updatedNotification.set("shouldRemind", true);
          notifications.push(updatedNotification);
        } else {
          notification.set("shouldRemind", false);
          notifications.push(notification);
        }
      } else {
        notification.set("shouldRemind", false);
        notifications.push(notification);
      }
    }

    await Notification.populate(notifications, {
      path: "taskAllocationId",
      select: "task description projectId priority taskStatus",
    });

    const result = notifications.map((notification) => {
      const data = notification.toObject();

      return {
        ...data,
        shouldRemind: notification.get("shouldRemind"),
      };
    });

    const unreadCount = result.filter(
      (notification) => !notification.isRead
    ).length;

    return res.status(200).json({
      success: true,
      notifications: result,
      unreadCount,
    });
  } catch (error) {
    console.error("Get Notifications Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch notifications.",
      error: error.message,
    });
  }
};

export const markNotificationAsRead = async (req, res) => {
  try {
    const employeeId = req.user?.id;
    const companyId = req.user?.companyId;
    const { notificationId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
    }

    const notification = await Notification.findOneAndUpdate(
      {
        _id: notificationId,
        employeeId,
        companyId,
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Notification marked as read.",
      notification,
    });
  } catch (error) {
    console.error("Mark Notification Read Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to mark notification as read.",
      error: error.message,
    });
  }
};

export const acknowledgeNotification = async (req, res) => {
  try {
    const employeeId = req.user?.id;
    const companyId = req.user?.companyId;
    const { notificationId } = req.params;

    if (!employeeId || !companyId) {
      return res.status(400).json({
        success: false,
        message: "Employee or company information is missing.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
    }

    const notification = await Notification.findOneAndUpdate(
      {
        _id: notificationId,
        employeeId,
        companyId,
      },
      {
        $set: {
          isAcknowledged: true,
          acknowledgedAt: new Date(),
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Notification acknowledged successfully.",
      notification,
    });
  } catch (error) {
    console.error("Acknowledge Notification Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to acknowledge notification.",
      error: error.message,
    });
  }
};

export const getCompanyNotifications = async (req, res) => {
  try {
    const companyId = req.user?.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company information is missing.",
      });
    }

    const notifications = await Notification.find({
      companyId,
    })
      .populate({
        path: "taskAllocationId",
        select: "task description projectId priority taskStatus",
      })
      .populate({
        path: "employeeId",
        select: "name employeeId",
      })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const result = notifications.map((notification) => {
      const now = new Date();
      const reminderCutoff = new Date(
        now.getTime() - 15 * 60 * 1000
      );

      const shouldRemind =
        notification.dueDate &&
        new Date(notification.dueDate) <= now &&
        notification.isAcknowledged !== true &&
        (
          !notification.lastReminderAt ||
          new Date(notification.lastReminderAt) <= reminderCutoff
        );

      return {
        ...notification,
        shouldRemind: !!shouldRemind,
      };
    });

    const unreadCount = result.filter(
      (notification) => !notification.isRead
    ).length;

    return res.status(200).json({
      success: true,
      notifications: result,
      unreadCount,
    });
  } catch (error) {
    console.error("Get Company Notifications Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch company notifications.",
      error: error.message,
    });
  }
};

export const replyToNotification = async (req, res) => {
  try {
    const employeeId = req.user?.id;
    const companyId = req.user?.companyId;
    const { notificationId } = req.params;
    const { reply } = req.body;

    if (!employeeId || !companyId) {
      return res.status(400).json({
        success: false,
        message: "Employee or company information is missing.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
    }

    if (!reply || !reply.trim()) {
      return res.status(400).json({
        success: false,
        message: "Reply message is required.",
      });
    }

    const notification = await Notification.findOneAndUpdate(
      {
        _id: notificationId,
        employeeId,
        companyId,
      },
      {
        $push: {
          replies: {
            message: reply.trim(),
            repliedAt: new Date(),
          },
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Reply sent successfully.",
      notification,
    });
  } catch (error) {
    console.error("Reply Notification Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to send reply.",
      error: error.message,
    });
  }
};