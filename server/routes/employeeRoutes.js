
import express from "express";
import multer from "multer";
import fs from "fs";
import path from "path";

import {
  createEmployee,
  loginEmployee,
  logoutEmployee,
  getEmployeeProfile,
  getMyEmployeeProfile,
  updateMyEmployeeProfile,
  getAllEmployees,
  getCompanyEmployees,
  getDepartmentEmployees,
  getRoleEmployees,
  getEmployeeById,
  updateEmployee,
  updateEmployeePassword,
  updateEmployeeStatus,
  deleteEmployee,
  forgotPassword,
  verifyOtp,
  resetPassword,
  resendOtp,
  getAllCompanyEmployees,
  deleteMyEmployeeDocument,

  // HR Profile Change Request Controllers
  getHRProfileChangeRequests,
  approveProfileChangeRequest,
  rejectProfileChangeRequest,
  getMySubordinateEmployees,
} from "../controllers/employeeController.js";

import superAdminAuth from "../middleware/superAdminAuth.js";
import employeeAuth from "../middleware/employeeAuth.js";
import superAdminCompanyAuth from "../middleware/superAdminCompanyAuth.js";

const router = express.Router();

// =========================================
// ACTIVE UPLOAD DIRECTORY
// Super Admin uploads
// =========================================

const uploadDir = path.resolve("uploads");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },

  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );

    cb(null, `${Date.now()}-${safeName}`);
  },
});

// =========================================
// COMMON FILE VALIDATION
// =========================================

const validateEmployeeFile = (req, file, cb) => {
  const extension = path.extname(file.originalname).toLowerCase();

  const allowedImageTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/bmp",
    "image/tiff",
  ];

  const allowedImageExtensions = [
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".bmp",
    ".tif",
    ".tiff",
  ];

  const isImage =
    allowedImageTypes.includes(file.mimetype) &&
    allowedImageExtensions.includes(extension);

  const isPdf =
    file.mimetype === "application/pdf" &&
    extension === ".pdf";

  if (file.fieldname === "profilePic") {
    if (isImage) return cb(null, true);

    return cb(
      new Error("Profile picture must be a valid image.")
    );
  }

  if (file.fieldname === "documents") {
    if (isImage || isPdf) return cb(null, true);

    return cb(
      new Error("Only PDF and image documents are allowed.")
    );
  }

  return cb(new Error("Invalid file field."));
};

// =========================================
// SUPER ADMIN UPLOAD MIDDLEWARE
// =========================================

const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 21,
  },

  fileFilter: validateEmployeeFile,
});

const uploadEmployeeFiles = upload.fields([
  { name: "profilePic", maxCount: 1 },
  { name: "documents", maxCount: 20 },
]);

// =========================================
// PENDING PROFILE CHANGE UPLOAD DIRECTORY
// =========================================

const pendingUploadDir = path.resolve(
  "uploads",
  "profile-change-requests"
);

if (!fs.existsSync(pendingUploadDir)) {
  fs.mkdirSync(pendingUploadDir, { recursive: true });
}

// =========================================
// PENDING STORAGE
// Each employee gets a separate folder
// =========================================

const pendingStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const employeeId = req.user?.id;

    if (!employeeId) {
      return cb(
        new Error("Employee authentication required.")
      );
    }

    const employeePendingDir = path.join(
      pendingUploadDir,
      String(employeeId)
    );

    try {
      fs.mkdirSync(employeePendingDir, {
        recursive: true,
      });

      cb(null, employeePendingDir);
    } catch (error) {
      cb(error);
    }
  },

  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );

    cb(null, `${Date.now()}-${safeName}`);
  },
});

// =========================================
// PENDING UPLOAD MIDDLEWARE
// =========================================

const uploadProfileChangeFiles = multer({
  storage: pendingStorage,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 21,
  },

  fileFilter: validateEmployeeFile,
});

const uploadProfileChangeRequestFiles =
  uploadProfileChangeFiles.fields([
    { name: "profilePic", maxCount: 1 },
    { name: "documents", maxCount: 20 },
  ]);

// =========================================
// PUBLIC AUTHENTICATION ROUTES
// =========================================

router.post("/login", loginEmployee);
router.post("/forgot-password", forgotPassword);
router.post("/verify-otp", verifyOtp);
router.post("/reset-password", resetPassword);
router.post("/resend-otp", resendOtp);

// =========================================
// EMPLOYEE PROTECTED ROUTES
// =========================================

router.post(
  "/logout",
  employeeAuth,
  logoutEmployee
);

router.get(
  "/profile/me",
  employeeAuth,
  getMyEmployeeProfile
);

// Profile update:
// Normal fields update directly.
// Picture and documents go to HR approval.
router.put(
  "/profile/me",
  employeeAuth,
  uploadProfileChangeRequestFiles,
  updateMyEmployeeProfile
);

// Document delete request
router.delete(
  "/profile/me/documents/:documentId",
  employeeAuth,
  deleteMyEmployeeDocument
);

// Employee password change request
router.patch(
  "/:employeeId/password",
  employeeAuth,
  updateEmployeePassword
);

// =========================================
// HR PROFILE CHANGE REQUEST ROUTES
// =========================================

// HR: Get pending requests
router.get(
  "/profile-change-requests/hr",
  employeeAuth,
  getHRProfileChangeRequests
);

// HR: Approve request
router.patch(
  "/profile-change-requests/:requestId/approve",
  employeeAuth,
  approveProfileChangeRequest
);

// HR: Reject request
router.patch(
  "/profile-change-requests/:requestId/reject",
  employeeAuth,
  rejectProfileChangeRequest
);

// =========================================
// SUPER ADMIN PROTECTED ROUTES
// =========================================

router.post(
  "/",
  superAdminAuth,
  uploadEmployeeFiles,
  createEmployee
);

router.get(
  "/",
  superAdminAuth,
  getAllEmployees
);

router.get(
  "/company/:companyId",
  superAdminAuth,
  getCompanyEmployees
);

router.get(
  "/company/:companyId/employee",
  employeeAuth,
  getCompanyEmployees
);

router.get(
  "/department/:departmentId",
  superAdminAuth,
  getDepartmentEmployees
);

router.get(
  "/role/:roleId",
  superAdminAuth,
  getRoleEmployees
);

// =========================================
// COMPANY EMPLOYEES
// =========================================

router.get(
  "/company/employees",
  superAdminCompanyAuth,
  getAllCompanyEmployees
);

router.get(
  "/my-company/employees",
  employeeAuth,
  getAllCompanyEmployees
);

router.get(
  "/my-subordinates",
  employeeAuth,
  getMySubordinateEmployees
);

// =========================================
// SUPER ADMIN EMPLOYEE OPERATIONS
// =========================================

router.get(
  "/:employeeId",
  superAdminAuth,
  getEmployeeById
);

router.put(
  "/:employeeId",
  superAdminAuth,
  uploadEmployeeFiles,
  updateEmployee
);

router.patch(
  "/:employeeId/status",
  superAdminAuth,
  updateEmployeeStatus
);

router.delete(
  "/:employeeId",
  superAdminAuth,
  deleteEmployee
);


export default router;