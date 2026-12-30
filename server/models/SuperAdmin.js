import mongoose from "mongoose";

const superAdminSchema = new mongoose.Schema(
  {
    superAdminId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
    },
        // SUPER ADMIN / COMPANY ADMIN
    role: {
      type: String,
      enum: ["superadmin", "admin"],
      default: "superadmin",
    },

    // Admin হলে নির্দিষ্ট Company থাকবে
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      default: null,
    },
    
    profilePic: {
      type: String,
      default: "",
    },

    resetOtp: {
      type: String,
      default: null,
    },

    resetOtpExpire: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const SuperAdmin = mongoose.model("SuperAdmin", superAdminSchema);

export default SuperAdmin;
