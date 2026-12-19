import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
      index: true,
    },

    taskAllocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TaskAllocation",
      required: true,
    },

    type: {
      type: String,
      enum: ["upcoming", "due", "overdue"],
      required: true,
    },

    title: {
      type: String,
      required: true,
    },

    message: {
      type: String,
      required: true,
    },

    dueDate: {
      type: Date,
      required: true,
    },

    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },

    readAt: {
      type: Date,
      default: null,
    },

    isAcknowledged: {
      type: Boolean,
      default: false,
      index: true,
    },

    acknowledgedAt: {
      type: Date,
      default: null,
    },
    replies: [
  {
    message: {
      type: String,
      required: true,
      trim: true,
    },
    repliedAt: {
      type: Date,
      default: Date.now,
    },
  },
],

    lastReminderAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// One notification per task per notification type.
notificationSchema.index(
  {
    taskAllocationId: 1,
    type: 1,
  },
  {
    unique: true,
  }
);

notificationSchema.index({
  companyId: 1,
  employeeId: 1,
  isRead: 1,
  createdAt: -1,
});

const Notification = mongoose.model(
  "Notification",
  notificationSchema
);

export default Notification;