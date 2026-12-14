import express from "express";

import {
  createTimesheet,
  syncCompletedDrafts,
  auditTimesheet,
  getDailyEfficiencyGraph,
  getMyTimesheets,
  getCompanyTimesheets,
  getTimesheetsForApproval,
  getCompanyEmployeesForTimesheet,
  getProjectsForTimesheet,
  startTask,
  endTask,
  startBreak,
  resumeTask,
  editTimesheet,
  getMyTimesheetWeeklyStatus,
  respondToRejection,
  getLastWeekEmployeeWorkSummary,
  saveCompletedDraftForAutoSync,
  deleteTimesheet,
  getEscalatedTimesheets
} from "../controllers/timesheetController.js";

import employeeOrSuperAdminAuth from "../middleware/employeeOrSuperAdminAuth.js";
import employeeAuth from "../middleware/employeeAuth.js";
import superAdminCompanyAuth from "../middleware/superAdminCompanyAuth.js";

const router = express.Router();

// =========================================
// EMPLOYEE DROPDOWN DATA
// =========================================

// Get company employees
router.get(
  "/company-employees",
  employeeAuth,
  getCompanyEmployeesForTimesheet
);

// Get all company projects and their modules
router.get(
  "/projects",
  employeeAuth,
  getProjectsForTimesheet
);
// Employee: Sync completed Redux drafts during attendance checkout
router.post(
  "/sync-completed-drafts",
  employeeAuth,
  syncCompletedDrafts
);
// =========================================
// TIMESHEET CRUD
// =========================================

// Employee: Get only own timesheets
router.get(
  "/",
  employeeAuth,
  getMyTimesheets
);

// Super Admin: Get all timesheets of a specific company
router.get(
  "/company/:companyId",
  superAdminCompanyAuth,
  getCompanyTimesheets
);

// Employee: Create timesheet
router.post(
  "/",
  employeeAuth,
  createTimesheet
);

// =========================================
// TIMESHEET APPROVAL
// =========================================

// Employee: Get timesheets submitted by child and grandchild role employees
router.get(
  "/approval",
  employeeAuth,
  getTimesheetsForApproval
);

// Employee: Approve or reject timesheet
router.patch(
  "/:id/audit",
  employeeAuth,
  auditTimesheet
);

// =========================================
// TASK TIME TRACKING
// =========================================

// Start task
router.patch(
  "/:id/start",
  employeeAuth,
  startTask
);

// End task
router.patch(
  "/:id/end",
  employeeAuth,
  endTask
);

// Start break
router.patch(
  "/:id/break/start",
  employeeAuth,
  startBreak
);

// Resume task after break
router.patch(
  "/:id/break/resume",
  employeeAuth,
  resumeTask
);
// Last week employee-wise working hours and status
router.get(
  "/last-week-employee-work-summary",employeeAuth,
  getLastWeekEmployeeWorkSummary
);
// =========================================
// DAILY EFFICIENCY GRAPH
// =========================================

// Super Admin: Specific company
router.get(
  "/company/:companyId/daily-efficiency",
  superAdminCompanyAuth,
  getDailyEfficiencyGraph
);

// Employee: Own company
router.get(
  "/my-company/daily-efficiency",
  employeeAuth,
  getDailyEfficiencyGraph
);

router.patch(
  "/:id/edit",
  employeeAuth,
  editTimesheet
);

router.get(
  "/my-weekly-status",
  employeeAuth,
  getMyTimesheetWeeklyStatus
);

// Employee: Backup completed drafts for midnight auto-save
router.post(
  "/save-completed-draft",
  employeeAuth,
  saveCompletedDraftForAutoSync
);

router.patch("/:id/respond-to-rejection", employeeAuth, respondToRejection);
router.delete("/:id", employeeAuth, deleteTimesheet);

// Grandparent: Get escalated timesheets
router.get("/escalated", employeeAuth, getEscalatedTimesheets);

export default router;