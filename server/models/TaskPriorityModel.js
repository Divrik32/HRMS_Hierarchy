import mongoose from "mongoose";

const taskPrioritySchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    Critical: {
      Time: {
        type: Number,
        default: 2,
      },
      employeeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        default: null,
      },
    },

    High: {
      Time: {
        type: Number,
        default: 4,
      },
      employeeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        default: null,
      },
    },

    Medium: {
      Time: {
        type: Number,
        default: 12,
      },
      employeeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        default: null,
      },
    },

    Low: {
      Time: {
        type: Number,
        default: 24,
      },
      employeeId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        default: null,
      },
    },
  },
  {
    timestamps: true,
  }
);

const TaskPriority = mongoose.model("TaskPriority", taskPrioritySchema);

export default TaskPriority;