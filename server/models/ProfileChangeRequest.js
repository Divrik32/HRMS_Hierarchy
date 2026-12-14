
import mongoose from "mongoose";

const profileChangeRequestSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },

    requestType: {
      type: String,
      enum: ["PROFILE_PICTURE", "DOCUMENT", "PASSWORD", "PROFILE_DETAILS",],
      required: true,
    },

    action: {
      type: String,
      enum: ["UPDATE", "REMOVE", "ADD", "DELETE", "CHANGE"],
      required: true,
    },

    targetDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    oldData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    newData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    // Password hash is never returned in normal queries.
    passwordHash: {
      type: String,
      select: false,
    },

    status: {
      type: String,
      enum: ["Pending", "Processing", "Approved", "Rejected"],
      default: "Pending",
    },

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    rejectionReason: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

profileChangeRequestSchema.index({
  companyId: 1,
  status: 1,
  createdAt: -1,
});

profileChangeRequestSchema.index({
  employeeId: 1,
  status: 1,
});

export default mongoose.model(
  "ProfileChangeRequest",
  profileChangeRequestSchema
);
