import mongoose from "mongoose";

// =====================================================
// BREAK SCHEMA
// Only one break is allowed per task
// =====================================================

const breakSchema = new mongoose.Schema(
  {
    startTime: {
      type: Date,
      required: true,
    },

    endTime: {
      type: Date,
      default: null,
    },

    duration: {
      type: Number,
      default: null,
      min: 0,
    },
  },
  {
    _id: false,
  }
);

// =====================================================
// TIMESHEET SCHEMA
// =====================================================

const timesheetSchema = new mongoose.Schema(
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

    clientTimesheetId: {
      type: String,
      default: null,
    },

    // =================================================
    // TASK TYPE
    // Project / Learning / Training
    // =================================================

    taskType: {
      type: String,
      enum: ["Project", "Learning", "Training"],
      default: "Project",
      required: true,
    },

    // =================================================
    // PROJECT
    // Required for ALL task types
    // =================================================

    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },

    // =================================================
    // TASK
    // =================================================

    task: {
      type: String,
      enum: [
        "Testing",
        "Development",
        "Learning",
        "Graphics",
        "Management",
        "Meeting",
      ],
      required: true,
    },

    // =================================================
    // DESCRIPTION
    // =================================================

    description: {
      type: String,
      trim: true,
      required: true,
    },

    // =================================================
    // DATE & TIME
    // =================================================

    date: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },

    // =================================================
    // TIME CALCULATIONS (ALL VALUES IN MINUTES)
    // =================================================

    estimatedTime: {
      type: Number,
      required: true,
      min: 0,
    },

    totalCompletionTime: {
      type: Number,
      default: null,
      min: 0,
    },

    idleTime: {  
      type: Number,
      default: 0,
      min: 0,
    },

    // Actual time - estimated time
    // Positive = Delay, Negative = Faster

    estimatedError: {
      type: Number,
      default: null,
    },

    // =================================================
    // TASK START & END
    // =================================================

    startTime: {
      type: Date,
      default: null,
    },

    endTime: {
      type: Date,
      default: null,
    },

    taskStatus: {
      type: String,
      enum: [
        "Not Started",
        "In Progress",
        "On Break",
        "Completed",
      ],
      default: "Not Started",
      index: true,
    },

    // =================================================
    // ONE-TIME BREAK
    // =================================================

    breakTime: {
      type: breakSchema,
      default: null,
    },

    // =================================================
    // EFFICIENCY
    // =================================================

    efficiency: {
      type: Number,
      default: null,
      min: 0,
    },

    // =================================================
    // REMARKS
    // =================================================

    remarks: {
      delayFast: {
        type: String,
        enum: ["Delay", "Fast", ""],
        default: "",
      },

      reason: {
        type: String,
        trim: true,
        default: "",
      },
    },

    // =================================================
    // APPROVAL
    // =================================================

    approvalStatus: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      index: true,
    },

    auditedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
    },

    // =================================================
    // REJECTION DETAILS
    // =================================================

    rejectionReason: {
      type: String,
      trim: true,
      default: "",
    },

    rejectionHistory: [
      {
        reason: {
          type: String,
          required: true,
        },

        rejectedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Employee",
          default: null,
        },

        rejectedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    // =====================================================
    // EMPLOYEE RESPONSE HISTORY
    // =====================================================

    employeeResponseHistory: [
      {
        response: {
          type: String,
          enum: ["Accepted", "Disagreed"],
          required: true,
        },

        reason: {
          type: String,
          trim: true,
          default: "",
        },

        respondedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    // =====================================================
    // RESUBMISSION TRACKING
    // =====================================================

    resubmissionCount: {
      type: Number,
      default: 0,
    },

    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
    },

    rejectedAt: {
      type: Date,
      default: null,
    },

    // =====================================================
    // TIMESHEET ESCALATION
    // =====================================================

    isEscalated: {
      type: Boolean,
      default: false,
      index: true,
    },

    escalatedToRoleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Role",
      default: null,
    },

    escalatedAt: {
      type: Date,
      default: null,
    },

    escalationReason: {
      type: String,
      trim: true,
      default: "",
    },

    taskAllocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TaskAllocation",
      default: null,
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

timesheetSchema.index({
  companyId: 1,
  employeeId: 1,
  date: -1,
});

timesheetSchema.index({
  companyId: 1,
  approvalStatus: 1,
  date: -1,
});

timesheetSchema.index({
  companyId: 1,
  projectId: 1,
  employeeId: 1,
});

timesheetSchema.index(
  {
    companyId: 1,
    employeeId: 1,
    clientTimesheetId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      clientTimesheetId: { $type: "string" },
    },
  }
);

// =====================================================
// ESCALATION INDEX
// =====================================================

timesheetSchema.index({
  companyId: 1,
  isEscalated: 1,
  escalatedToRoleId: 1,
  approvalStatus: 1,
  taskStatus: 1,
});

// =====================================================
// MODEL
// =====================================================

const Timesheet = mongoose.model("Timesheet", timesheetSchema);

export default Timesheet;
