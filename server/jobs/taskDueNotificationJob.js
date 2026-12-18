import cron from "node-cron";
import TaskAllocation from "../models/TaskAllocationModel.js";
import Notification from "../models/Notification.js";

// TESTING: 2 minutes
// PRODUCTION: change 2 to 15
const REMINDER_INTERVAL = 15 * 60 * 1000;

const processDueTaskNotifications = async () => {
  try {
    const now = new Date();

    const reminderCutoff = new Date(
      now.getTime() - REMINDER_INTERVAL
    );

    // Find all due tasks which are not completed.
    const dueTasks = await TaskAllocation.find({
      dueDate: { $lte: now },
      taskStatus: { $ne: "Done" },
    }).select(
      "_id companyId employeeId task description dueDate priority taskStatus"
    );

    const dueTaskIds = dueTasks.map((task) => task._id);

    if (!dueTaskIds.length) {
      return;
    }

    // 1. Create one notification per task.
    for (const task of dueTasks) {
      try {
        await Notification.updateOne(
          {
            taskAllocationId: task._id,
            type: "due",
          },
          {
            $setOnInsert: {
              companyId: task.companyId,
              employeeId: task.employeeId,
              taskAllocationId: task._id,
              type: "due",
              title: "Task Due",
              message: `Your allocated task "${task.task}" is due now.`,
              dueDate: task.dueDate,
              isRead: false,
              readAt: null,
              isAcknowledged: false,
              acknowledgedAt: null,
              lastReminderAt: now,
            },
          },
          {
            upsert: true,
          }
        );
      } catch (error) {
        if (error.code !== 11000) {
          console.error(
            `Notification creation failed for task ${task._id}:`,
            error
          );
        }
      }
    }

    // 2. Initialize lastReminderAt for older notifications.
    await Notification.updateMany(
      {
        taskAllocationId: { $in: dueTaskIds },
        type: "due",
        isAcknowledged: { $ne: true },
        $or: [
          { lastReminderAt: null },
          { lastReminderAt: { $exists: false } },
        ],
      },
      {
        $set: {
          lastReminderAt: now,
        },
      }
    );

    // 3. Repeat reminder after the configured interval.
    await Notification.updateMany(
      {
        taskAllocationId: { $in: dueTaskIds },
        type: "due",
        isAcknowledged: { $ne: true },
        lastReminderAt: { $lte: reminderCutoff },
      },
      {
        $set: {
          lastReminderAt: now,
        },
      }
    );

  } catch (error) {
    console.error(
      "Task Due Notification Job Error:",
      error
    );
  }
};

export const startTaskDueNotificationJob = () => {
  // Check once when the server starts.
  processDueTaskNotifications();
  // Check every minute.
  cron.schedule("* * * * *", () => {
    processDueTaskNotifications();
  });
  console.log("Task Due Notification Job Started.");
};