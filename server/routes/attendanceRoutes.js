import express from "express";

import {
  checkIn,
  checkOut,
  deleteAttendanceRequest,
  getAllAttendanceRequests,
  getAttendanceByDate,
  getAttendanceByDateRange,
  getAttendanceByMonth,
  getLast18DaysWorkingReport,
  getMonthlyDailyAttendancePercentage,
  getMyAttendance,
  getMyAttendanceRequestHistory,
  getTodayDepartmentAttendancePercentage,
  requestForHRAttendance,
  updateAttendanceRequestStatus,
  updateEmployeeAttendanceTime,
} from "../controllers/attendanceController.js";
import employeeAuth from "../middleware/employeeAuth.js";
import superAdminCompanyAuth from "../middleware/superAdminCompanyAuth.js";

const router = express.Router();

// =========================================
// EMPLOYEE ONLY ROUTES
// =========================================

router.post("/check-in", employeeAuth, checkIn);
router.patch("/check-out", employeeAuth, checkOut);

router.get("/my-attendance", employeeAuth, getMyAttendance);
router.get("/company", employeeAuth, getAttendanceByDate);
router.get(
  "/date-range",
  employeeAuth,
  getAttendanceByDateRange
);

router.get(
  "/monthly",
  employeeAuth,
  getAttendanceByMonth
);
router.post(
  "/request-hr",
  employeeAuth,
  requestForHRAttendance
);

router.patch(
  "/attendance-request/:requestId/status",
  employeeAuth,
  updateAttendanceRequestStatus
);

router.get(
  "/attendance-requests",
  employeeAuth,
  getAllAttendanceRequests
);
router.get("/my-attendance-request-history", employeeAuth, getMyAttendanceRequestHistory);
router.delete(
  "/attendance-request/:requestId",
  employeeAuth,
  deleteAttendanceRequest
);

// =========================================
// SUPER ADMIN + COMPANY ROUTES
// =========================================

router.post(
  "/super-admin/check-in",
  superAdminCompanyAuth,
  checkIn
);

router.patch(
  "/super-admin/check-out",
  superAdminCompanyAuth,
  checkOut
);

router.get(
  "/super-admin/my-attendance",
  superAdminCompanyAuth,
  getMyAttendance
);

router.get(
  "/super-admin/company",
  superAdminCompanyAuth,
  getAttendanceByDate
);

router.get(
  "/super-admin/date-range",
  superAdminCompanyAuth,
  getAttendanceByDateRange
);

router.get(
  "/super-admin/monthly",
  superAdminCompanyAuth,
  getAttendanceByMonth
);
router.put(
  "/update-employee-time",
  employeeAuth,
  updateEmployeeAttendanceTime
);
router.get(
  "/last-18-days-working-report",
  employeeAuth,
  getLast18DaysWorkingReport
);
router.get(
  "/monthly-daily-percentage",
  employeeAuth,
  getMonthlyDailyAttendancePercentage
);
router.get(
  "/super-admin/monthly-daily-percentage",
  superAdminCompanyAuth,
  getMonthlyDailyAttendancePercentage
);

router.get(
  "/today-department-percentage",
  employeeAuth,
  getTodayDepartmentAttendancePercentage
);

router.get(
  "/super-admin/today-department-percentage",
  superAdminCompanyAuth,
  getTodayDepartmentAttendancePercentage
);

export default router;