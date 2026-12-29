import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";

import {
  createLeaveRequest,
  getMyLeaveRequests,
  getPendingLeaveRequests,
  getSuperAdminPendingLeaveRequests,
  approveLeaveRequest,
  rejectLeaveRequest,
  resubmitLeaveRequest,
  withdrawLeaveRequest,
  getAllEmployeeLeaves,
  getAllCompanyEmployeeLeavesForSuperAdmin,
  getMyLeaveBalance,
  getCompanyCurrentYearLeaveSummary,
  getAllEmployeeLeaveBalances,
  getAllEmployeeLeaveBalancesForSuperAdmin,
  updateEmployeeLeaveBalance,
  acceptWithdrawalRequest,
  rejectWithdrawalRequest,
} from "../controllers/leaveController.js";

import employeeAuth from "../middleware/employeeAuth.js";
import superAdminCompanyAuth from "../middleware/superAdminCompanyAuth.js";
import { getCompOffCalendar } from "../services/leaveBusinessLogics.js";

const router = express.Router();

// =====================================================
// MULTER CONFIGURATION
// =====================================================

const uploadDirectory = path.join(
  process.cwd(),
  "uploads",
  "leaves"
);

if (!fs.existsSync(uploadDirectory)) {
  fs.mkdirSync(uploadDirectory, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDirectory);
  },

  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();

    const safeName = path
      .basename(file.originalname, extension)
      .replace(/[^a-zA-Z0-9_-]/g, "_");

    const uniqueName = `${Date.now()}-${Math.round(
      Math.random() * 1e9
    )}-${safeName}${extension}`;

    cb(null, uniqueName);
  },
});

const allowedMimeTypes = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
];

const fileFilter = (req, file, cb) => {
  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new Error(
        "Only PDF, DOC, DOCX, JPG, JPEG and PNG files are allowed."
      ),
      false
    );
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 5,
  },
});

const attachUploadedDocuments = (req, res, next) => {
  try {
    // Parse leaveDates from FormData
    if (typeof req.body.leaveDates === "string") {
      req.body.leaveDates = JSON.parse(req.body.leaveDates);
    }

    if (!Array.isArray(req.body.leaveDates)) {
      return res.status(400).json({
        success: false,
        message: "Leave dates must be an array.",
      });
    }

    // Convert FormData boolean string to actual boolean
    if (typeof req.body.isUnpaidLeave === "string") {
      req.body.isUnpaidLeave =
        req.body.isUnpaidLeave === "true";
    }

    // Parse existing documents retained during editing
    let existingDocuments = [];

    if (req.body.documents) {
      existingDocuments =
        typeof req.body.documents === "string"
          ? JSON.parse(req.body.documents)
          : req.body.documents;

      if (!Array.isArray(existingDocuments)) {
        return res.status(400).json({
          success: false,
          message: "Documents must be an array.",
        });
      }
    }

    // Add newly uploaded files
    const uploadedDocuments = (req.files || []).map((file) => ({
      fileName: file.originalname,
      fileUrl: `/uploads/leaves/${file.filename}`,
      fileType: file.mimetype,
      uploadedAt: new Date(),
    }));

    req.body.documents = [
      ...existingDocuments,
      ...uploadedDocuments,
    ];

    next();
  } catch (error) {
    console.error("Attach Leave Documents Error:", error);

    return res.status(400).json({
      success: false,
      message: "Invalid leave form data.",
      error: error.message,
    });
  }
};

// =====================================================
// EMPLOYEE — LEAVE APPLICATION
// =====================================================

router.post(
  "/",
  employeeAuth,
  upload.array("documents", 5),
  attachUploadedDocuments,
  createLeaveRequest
);

// =====================================================
// EMPLOYEE — OWN LEAVE INFORMATION
// =====================================================

router.get(
  "/my-balance",
  employeeAuth,
  getMyLeaveBalance
);

router.get(
  "/my-requests",
  employeeAuth,
  getMyLeaveRequests
);

router.get(
  "/comp-off/calendar",
  employeeAuth,
  getCompOffCalendar
);

// =====================================================
// EMPLOYEE — RESUBMIT REJECTED LEAVE REQUEST
// =====================================================

router.patch(
  "/:leaveRequestId/resubmit",
  employeeAuth,
  upload.array("documents", 5),
  attachUploadedDocuments,
  resubmitLeaveRequest
);

// =====================================================
// EMPLOYEE — WITHDRAW OWN PENDING LEAVE
// =====================================================

router.patch(
  "/:leaveRequestId/withdraw",
  employeeAuth,
  withdrawLeaveRequest
);

// =====================================================
// EMPLOYEE / HR — LEAVE APPROVALS
// =====================================================

router.get(
  "/pending",
  employeeAuth,
  getPendingLeaveRequests
);

router.patch(
  "/:leaveRequestId/approve",
  employeeAuth,
  approveLeaveRequest
);

router.patch(
  "/:leaveRequestId/reject",
  employeeAuth,
  rejectLeaveRequest
);

// =====================================================
// SUPER ADMIN — TOP-LEVEL EMPLOYEE LEAVE APPROVALS
// =====================================================

router.get(
  "/super-admin/pending",
  superAdminCompanyAuth,
  getSuperAdminPendingLeaveRequests
);

router.patch(
  "/:leaveRequestId/super-admin/approve",
  superAdminCompanyAuth,
  approveLeaveRequest
);

router.patch(
  "/:leaveRequestId/super-admin/reject",
  superAdminCompanyAuth,
  rejectLeaveRequest
);

// =====================================================
// SUPER ADMIN AND HR — ALL EMPLOYEE LEAVES
// =====================================================

router.get(
  "/super-admin/all-employee-leaves",
  superAdminCompanyAuth,
  getAllCompanyEmployeeLeavesForSuperAdmin
);

router.get("/all-employee-leaves", employeeAuth, getAllEmployeeLeaves);
router.get("/all-employee-leave-balances", employeeAuth, getAllEmployeeLeaveBalances);

// =====================================================
// EMPLOYEE — CURRENT YEAR LEAVE SUMMARY
// =====================================================

router.get(
  "/employee/current-year-summary",
  employeeAuth,
  getCompanyCurrentYearLeaveSummary
);

// =====================================================
// SUPER ADMIN — COMPANY CURRENT YEAR LEAVE SUMMARY
// =====================================================

router.get(
  "/company/:companyId/current-year-summary",
  superAdminCompanyAuth,
  getCompanyCurrentYearLeaveSummary
);

router.get(
  "/super-admin/all-employee-leave-balances",
  superAdminCompanyAuth,
  getAllEmployeeLeaveBalancesForSuperAdmin
);
router.put(
  "/update-employee-leave-balance",
  superAdminCompanyAuth,
  updateEmployeeLeaveBalance
);

// =====================================================
// EMPLOYEE — WITHDRAWAL REQUEST APPROVAL / REJECTION
// =====================================================

router.patch(
  "/:leaveRequestId/withdrawal/accept",
  employeeAuth,
  acceptWithdrawalRequest
);

router.patch(
  "/:leaveRequestId/withdrawal/reject",
  employeeAuth,
  rejectWithdrawalRequest
);

export default router;