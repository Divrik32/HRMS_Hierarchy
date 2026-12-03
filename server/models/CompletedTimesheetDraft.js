import mongoose from "mongoose";

const completedTimesheetDraftSchema = new mongoose.Schema(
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
      required: true,
    },

    // Original completed task data
    draft: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

completedTimesheetDraftSchema.index(
  {
    companyId: 1,
    employeeId: 1,
    clientTimesheetId: 1,
  },
  {
    unique: true,
  }
);

const CompletedTimesheetDraft = mongoose.model(
  "CompletedTimesheetDraft",
  completedTimesheetDraftSchema
);

export default CompletedTimesheetDraft;