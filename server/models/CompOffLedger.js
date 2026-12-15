
import mongoose from "mongoose";

// Extra work for each date
const extraWorkDateSchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: true,
    },

    extraMinutes: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  {
    _id: false,
  }
);

const compOffLedgerSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },

    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    // Date-wise extra working time
    dates: {
      type: [extraWorkDateSchema],
      default: [],
    },

    compOffTickets: {
      // Number of Comp-Off tickets waiting for HR
      pending: {
        type: Number,
        default: 0,
        min: 0,
      },

      // Remaining extra working time after generating tickets
      remainingExtraTime: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
  },
  {
    timestamps: true,
  }
);

compOffLedgerSchema.index(
  { companyId: 1, employeeId: 1 },
  { unique: true }
);

export default mongoose.model("CompOffLedger", compOffLedgerSchema);