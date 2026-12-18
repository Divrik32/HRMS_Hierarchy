import mongoose from "mongoose";

const taskAllocationSchema = new mongoose.Schema(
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

    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    taskType: {
      type: String,
      enum: ["Project", "Learning", "Training"],
      default: "Project",
      required: true,
    },

    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },

    task: {
      type: String,
      enum: [ "Testing", "Development", "Learning", "Graphics", "Management", "Meeting" ],
      required: true,
    },

    description: {
      type: String,
      trim: true,
      required: true,
    },

    priority: {
      type: String,
      enum: ["Critical", "High", "Medium", "Low"],
      default: "Medium",
      required: true,
      index: true,
    },

    dueDate: {
      type: Date,
      required: true,
      index: true,
    },

    estimatedTime: {
      type: Number,
      required: true,
      min: 0,
    },

    slaOverride: {
      type: Number,
      default: null,
      min: 1,
    },

    taskStatus: {
      type: String,
      enum: [
        "To Do",
        "In Progress",
        "Blocked",
        "Done",
      ],
      default: "To Do",
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// =====================================================
// INDEXES
// =====================================================


taskAllocationSchema.index({
  companyId: 1,
  projectId: 1,
  employeeId: 1,
});

taskAllocationSchema.index({
  companyId: 1,
  priority: 1,
  dueDate: 1,
});

const TaskAllocation = mongoose.model(
  "TaskAllocation",
  taskAllocationSchema
);

export default TaskAllocation;