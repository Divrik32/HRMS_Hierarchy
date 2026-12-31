import mongoose from "mongoose";
import Timesheet from "../models/TimesheetModel.js";
import Project from "../models/Project.js";
import Employee from "../models/Employee.js";
import Role from "../models/Role.js";
import Holiday from "../models/Holiday.js";
import CompletedTimesheetDraft from "../models/CompletedTimesheetDraft.js";
import TaskAllocation from "../models/TaskAllocationModel.js";
// =====================================================
// COMMON HELPERS
// =====================================================

const taskActionError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const runTaskTransaction = async (callback) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

const updateTaskAllocationStatus = async (timesheet, status, session) => {
  if (!timesheet.taskAllocationId) return;
  const allocation = await TaskAllocation.findOne({ _id: timesheet.taskAllocationId, companyId: timesheet.companyId, employeeId: timesheet.employeeId }).session(session);
  if (!allocation) throw taskActionError(404, "Linked task allocation was not found.");
  allocation.taskStatus = status;
  await allocation.save({ session });
};
const syncTaskAllocationFields = async (timesheet) => {
  if (!timesheet.taskAllocationId) return;

  const allocation = await TaskAllocation.findOne({
    _id: timesheet.taskAllocationId,
    companyId: timesheet.companyId,
    employeeId: timesheet.employeeId,
  });

  // Linked allocation না থাকলে Timesheet update আটকাবে না
  if (!allocation) return;

  const fieldsToSync = [
    "taskType",
    "projectId",
    "task",
    "description",
    "estimatedTime",
  ];

  let changed = false;

  for (const field of fieldsToSync) {
    if (timesheet[field] !== undefined) {
      allocation[field] = timesheet[field];
      changed = true;
    }
  }

  if (changed) {
    await allocation.save();
  }
};

// =====================================================
// DATE FILTER HELPER — DAY / WEEK / MONTH / CUSTOM
// =====================================================

const getTimesheetDateFilter = (query) => {
  const { period, date, startDate, endDate } = query;

  const isValidDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
      return false;
    }

    const parsed = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  };

  // Custom date range
  if (startDate || endDate) {
    if (
      !startDate ||
      !endDate ||
      !isValidDate(startDate) ||
      !isValidDate(endDate)
    ) {
      return {
        error: "Please provide valid startDate and endDate in YYYY-MM-DD format.",
      };
    }

    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T00:00:00.000Z`);

    if (start > end) {
      return {
        error: "endDate must be on or after startDate.",
      };
    }

    end.setUTCDate(end.getUTCDate() + 1);

    return {
      filter: {
        $gte: start,
        $lt: end,
      },
    };
  }

  // No period means all dates
  if (!period) {
    return { filter: null };
  }

  if (!["day", "week", "month"].includes(period)) {
    return {
      error: "Period must be day, week or month.",
    };
  }

  const anchorDate = date || new Date().toISOString().slice(0, 10);

  if (!isValidDate(anchorDate)) {
    return {
      error: "Please provide a valid date in YYYY-MM-DD format.",
    };
  }

  const start = new Date(`${anchorDate}T00:00:00.000Z`);
  const end = new Date(start);

  if (period === "day") {
    end.setUTCDate(end.getUTCDate() + 1);
  }

  if (period === "week") {
    // Monday is the first day of the week.
    const day = start.getUTCDay();
    const difference = day === 0 ? -6 : 1 - day;

    start.setUTCDate(start.getUTCDate() + difference);

    end.setTime(start.getTime());
    end.setUTCDate(end.getUTCDate() + 7);
  }

  if (period === "month") {
    start.setUTCDate(1);

    end.setTime(start.getTime());
    end.setUTCMonth(end.getUTCMonth() + 1);
  }

  return {
    filter: {
      $gte: start,
      $lt: end,
    },
  };
};
const isValidObjectId = (id) =>
  Boolean(id && mongoose.Types.ObjectId.isValid(id));

const getEmployeeId = (req) =>
  req.user?._id ||
  req.user?.employeeId ||
  req.user?.id;

const isSuperAdmin = (req) =>
  req.user?.role === "superadmin" ||
  req.user?.role === "Super Admin";

const isAdminOrSuperAdmin = (req) =>
  ["superadmin", "Super Admin", "admin"].includes(req.user?.role);

const isEmployee = (req) =>
  req.user?.role === "employee";

const getCompanyId = (req) =>
  isAdminOrSuperAdmin(req)
    ? req.companyId || req.params?.companyId
    : req.user?.companyId;

const getAuthenticatedEmployee = async (req, companyId) => {
  const employeeId = getEmployeeId(req);

  if (!isValidObjectId(employeeId)) {
    return null;
  }

  return Employee.findOne({
    _id: employeeId,
    companyId,
  }).select("_id name empId roleId companyId");
};

// All duration values are stored in minutes.
const getMinutes = (value) => {
  const number = Number(value);

  if (
    value === "" ||
    value === null ||
    value === undefined ||
    !Number.isFinite(number) ||
    number < 0 ||
    !Number.isInteger(number)
  ) {
    return null;
  }

  return number;
};

// Calculate fields derived from task start/end time.
const calculateTaskTime = (timesheet) => {
  if (!timesheet.startTime || !timesheet.endTime) {
    timesheet.totalCompletionTime = null;
    timesheet.estimatedError = null;
    timesheet.efficiency = null;
    return;
  }

  const durationMs =
    new Date(timesheet.endTime).getTime() -
    new Date(timesheet.startTime).getTime();

  if (durationMs <= 0) {
    throw new Error("End time must be later than start time.");
  }

  const totalMinutes = Math.round(durationMs / 60000);

  timesheet.totalCompletionTime = totalMinutes;

  timesheet.estimatedError =
    totalMinutes - Number(timesheet.estimatedTime);

  // Efficiency = Estimated Time / Actual Completion Time * 100
  timesheet.efficiency =
    totalMinutes > 0
      ? Number(
          (
            (Number(timesheet.estimatedTime) / totalMinutes) *
            100
          ).toFixed(2)
        )
      : null;
};

// =====================================================
// GET ALL EMPLOYEES OF LOGGED-IN EMPLOYEE'S COMPANY
// =====================================================

export const getCompanyEmployeesForTimesheet = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "A valid company ID is required.",
      });
    }

    const employees = await Employee.find({
      companyId,
    })
      .select("_id name empId roleId")
      .populate("roleId", "roleName")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: employees.length,
      employees,
    });
  } catch (error) {
    console.error("Get Company Employees Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch company employees.",
      error: error.message,
    });
  }
};

// =====================================================
// GET ALL ACTIVE PROJECTS OF COMPANY
// No roleAccess / employeeAccess filtering
// =====================================================

export const getProjectsForTimesheet = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "A valid company ID is required.",
      });
    }

    const projects = await Project.find({
      companyId,
      status: "active",
    })
      .select("_id projectName projectCode")
      .sort({ projectName: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: projects.length,
      projects,
    });
  } catch (error) {
    console.error("Get Timesheet Projects Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch projects.",
      error: error.message,
    });
  }
};

// =====================================================
// CREATE TIMESHEET — LOGGED-IN EMPLOYEE
// =====================================================

// =====================================================
// CREATE TIMESHEET — LOGGED-IN EMPLOYEE
// Project required for ALL task types
// Task is selected from ENUM
// Description is mandatory for ALL task types
// =====================================================

export const createTimesheet = async (req, res) => {
  try {
    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "Only employees can create their timesheets.",
      });
    }

    const companyId = req.user?.companyId;
    const employeeId = getEmployeeId(req);

    if (
      !isValidObjectId(companyId) ||
      !isValidObjectId(employeeId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication details are missing.",
      });
    }

    const {
      taskType = "Project",
      projectId,
      task,
      description,
      estimatedTime,
    } = req.body;

    // =========================================
    // TASK TYPE VALIDATION
    // =========================================

    const allowedTaskTypes = [
      "Project",
      "Learning",
      "Training",
    ];

    if (!allowedTaskTypes.includes(taskType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid task type.",
      });
    }

    // =========================================
    // TASK ENUM VALIDATION
    // =========================================

    const allowedTasks = [
      "Testing",
      "Development",
      "Learning",
      "Graphics",
      "Management",
      "Meeting",
    ];

    if (!allowedTasks.includes(task)) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid task.",
      });
    }

    // =========================================
    // PROJECT VALIDATION
    // Required for ALL task types
    // =========================================

    if (!isValidObjectId(projectId)) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid project.",
      });
    }

    // =========================================
    // DESCRIPTION VALIDATION
    // Required for ALL task types
    // =========================================

    if (
      typeof description !== "string" ||
      !description.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Description is required.",
      });
    }

    // =========================================
    // ESTIMATED TIME VALIDATION
    // =========================================

    const estimatedMinutes = getMinutes(estimatedTime);

    if (
      estimatedMinutes === null ||
      estimatedMinutes <= 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Estimated time must be a positive number of minutes.",
      });
    }

    // =========================================
    // EMPLOYEE VALIDATION
    // =========================================

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
    }).select("_id");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message:
          "Logged-in employee was not found in this company.",
      });
    }

    // =========================================
    // PROJECT VALIDATION
    // All active company projects are allowed
    // No roleAccess / employeeAccess filtering
    // =========================================

    const project = await Project.findOne({
      _id: projectId,
      companyId,
      status: "active",
    }).select("_id projectName projectCode");

    if (!project) {
      return res.status(404).json({
        success: false,
        message:
          "Active project not found in this company.",
      });
    }

    // =========================================
    // CREATE TIMESHEET
    // =========================================

    const timesheet = await Timesheet.create({
      companyId,
      employeeId: employee._id,

      taskType,

      projectId: project._id,

      task,

      description: description.trim(),

      estimatedTime: estimatedMinutes,

      // Schema defaults:
      // date
      // idleTime
      // taskStatus
      // approvalStatus
    });

    return res.status(201).json({
      success: true,
      message: "Timesheet created successfully.",
      timesheet,
    });
  } catch (error) {
    console.error("Create Timesheet Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create timesheet.",
      error: error.message,
    });
  }
};

// =====================================================
// GET GLOBAL TIMESHEETS — EMPLOYEE & SUPER ADMIN
// =====================================================

export const getTimesheetsByCompany = async (req, res) => {
  try {
    if (!isAdminOrSuperAdmin(req) && !isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to view timesheets.",
      });
    }

    const companyId = getCompanyId(req);

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "A valid company ID is required.",
      });
    }

    const timesheets = await Timesheet.find({
      companyId,
    })
      .populate({
        path: "employeeId",
        select: "name empId roleId",
        populate: {
          path: "roleId",
          select: "roleName",
        },
      })
      .populate("projectId", "projectName projectCode")
      .populate("auditedBy", "name empId")
      .populate("rejectedBy", "name empId")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: timesheets.length,
      timesheets,
    });
  } catch (error) {
    console.error("Get Company Timesheets Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch company timesheets.",
      error: error.message,
    });
  }
};


// =====================================================
// START TASK
// =====================================================
export const startTask = async (req, res) => {
  try {
    if (!isEmployee(req)) return res.status(403).json({ success: false, message: "Only employees can start tasks." });
    const companyId = req.user?.companyId;
    const employeeId = getEmployeeId(req);
    const { id } = req.params;
    if (!isValidObjectId(companyId) || !isValidObjectId(employeeId) || !isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid employee, company or timesheet ID." });
    const timesheet = await runTaskTransaction(async (session) => {
      const doc = await Timesheet.findOne({ _id: id, companyId, employeeId }).session(session);
      if (!doc) throw taskActionError(404, "Your timesheet was not found.");
      if (doc.approvalStatus !== "Pending") throw taskActionError(403, "Only pending timesheets can be started.");
      if (doc.taskStatus !== "Not Started" || doc.startTime || doc.endTime) {
  throw taskActionError(400, "This task has already been started or completed.");
}

// Prevent starting another task while a different task is In Progress.
// Tasks that are On Break will not block a new task.
const anotherRunningTask = await Timesheet.findOne({
  _id: { $ne: doc._id },
  companyId,
  employeeId,
  taskStatus: "In Progress",
  endTime: null,
}).session(session);

if (anotherRunningTask) {
  throw taskActionError(
    400,
    "Please put your current task on break before starting another task."
  );
}

doc.startTime = new Date();
      doc.taskStatus = "In Progress";
      await doc.save({ session });
      await updateTaskAllocationStatus(doc, "In Progress", session);
      return doc;
    });
    return res.status(200).json({ success: true, message: "Task started successfully.", timesheet });
  } catch (error) {
    console.error("Start Task Error:", error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : "Failed to start task.", ...(error.statusCode ? {} : { error: error.message }) });
  }
};

// =====================================================
// END TASK
// =====================================================
export const endTask = async (req, res) => {
  try {
    if (!isEmployee(req)) return res.status(403).json({ success: false, message: "Only employees can end tasks." });
    const companyId = req.user?.companyId;
    const employeeId = getEmployeeId(req);
    const { id } = req.params;
    if (!isValidObjectId(companyId) || !isValidObjectId(employeeId) || !isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid employee, company or timesheet ID." });
    const timesheet = await runTaskTransaction(async (session) => {
      const doc = await Timesheet.findOne({ _id: id, companyId, employeeId }).session(session);
      if (!doc) throw taskActionError(404, "Your timesheet was not found.");
      if (doc.taskStatus !== "In Progress" || !doc.startTime || doc.endTime) throw taskActionError(400, "Task must be in progress before it can be ended.");
      if (doc.breakTime && !doc.breakTime.endTime) throw taskActionError(400, "Resume your break before ending the task.");
      doc.endTime = new Date();
      try {
        calculateTaskTime(doc);
      } catch (error) {
        throw taskActionError(400, error.message);
      }
      doc.taskStatus = "Completed";
      await doc.save({ session });
      await updateTaskAllocationStatus(doc, "Done", session);
      return doc;
    });
    return res.status(200).json({ success: true, message: "Task completed successfully.", timesheet });
  } catch (error) {
    console.error("End Task Error:", error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : "Failed to end task.", ...(error.statusCode ? {} : { error: error.message }) });
  }
};

// =====================================================
// START BREAK — ONLY ONE BREAK PER TASK
// =====================================================
export const startBreak = async (req, res) => {
  try {
    if (!isEmployee(req)) return res.status(403).json({ success: false, message: "Only employees can start a break." });
    const companyId = req.user?.companyId;
    const employeeId = getEmployeeId(req);
    const { id } = req.params;
    if (!isValidObjectId(companyId) || !isValidObjectId(employeeId) || !isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid employee, company or timesheet ID." });
    const timesheet = await runTaskTransaction(async (session) => {
      const doc = await Timesheet.findOne({ _id: id, companyId, employeeId }).session(session);
      if (!doc) throw taskActionError(404, "Your timesheet was not found.");
      if (doc.taskStatus !== "In Progress" || !doc.startTime || doc.endTime) throw taskActionError(400, "A break can only be started while a task is in progress.");
      if (doc.breakTime) throw taskActionError(400, "Only one break is allowed for each task.");
      doc.breakTime = { startTime: new Date(), endTime: null, duration: null };
      doc.taskStatus = "On Break";
      await doc.save({ session });
      await updateTaskAllocationStatus(doc, "In Progress", session);
      return doc;
    });
    return res.status(200).json({ success: true, message: "Break started successfully.", timesheet });
  } catch (error) {
    console.error("Start Break Error:", error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : "Failed to start break.", ...(error.statusCode ? {} : { error: error.message }) });
  }
};

// =====================================================
// RESUME TASK AFTER BREAK
// =====================================================
export const resumeTask = async (req, res) => {
  try {
    if (!isEmployee(req)) return res.status(403).json({ success: false, message: "Only employees can resume a task." });
    const companyId = req.user?.companyId;
    const employeeId = getEmployeeId(req);
    const { id } = req.params;
    if (!isValidObjectId(companyId) || !isValidObjectId(employeeId) || !isValidObjectId(id)) return res.status(400).json({ success: false, message: "Invalid employee, company or timesheet ID." });
    const timesheet = await runTaskTransaction(async (session) => {
      const doc = await Timesheet.findOne({ _id: id, companyId, employeeId }).session(session);
      if (!doc) throw taskActionError(404, "Your timesheet was not found.");
if (doc.taskStatus !== "On Break" || !doc.breakTime || doc.breakTime.endTime) {
  throw taskActionError(400, "There is no active break to resume.");
}

// Prevent resuming this task while another task is In Progress.
const anotherRunningTask = await Timesheet.findOne({
  _id: { $ne: doc._id },
  companyId,
  employeeId,
  taskStatus: "In Progress",
  endTime: null,
}).session(session);

if (anotherRunningTask) {
  throw taskActionError(
    400,
    "Please put your current task on break before resuming this task."
  );
}

const breakEndTime = new Date();
      const breakDurationMs = breakEndTime.getTime() - new Date(doc.breakTime.startTime).getTime();
      if (breakDurationMs < 0) throw taskActionError(400, "Invalid break time.");
      doc.breakTime.endTime = breakEndTime;
      doc.breakTime.duration = Math.round(breakDurationMs / 60000);
      doc.taskStatus = "In Progress";
      await doc.save({ session });
      await updateTaskAllocationStatus(doc, "In Progress", session);
      return doc;
    });
    return res.status(200).json({ success: true, message: "Task resumed successfully.", timesheet });
  } catch (error) {
    console.error("Resume Task Error:", error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : "Failed to resume task.", ...(error.statusCode ? {} : { error: error.message }) });
  }
};

// =====================================================
// AUDIT TIMESHEET — APPROVE OR REJECT
// Only parent / grandparent role can audit.
// =====================================================

export const auditTimesheet = async (req, res) => {
  try {
    const { id } = req.params;
    const { approvalStatus, rejectionReason } = req.body;

    const auditorId = getEmployeeId(req);
    const companyId = req.user?.companyId;

    // =========================================
    // AUTHENTICATION
    // =========================================

    if (!isEmployee(req) || !companyId) {
      return res.status(403).json({
        success: false,
        message:
          "Only employees in the parent or grandparent role can audit timesheets.",
      });
    }

    // =========================================
    // VALIDATE TIMESHEET ID
    // =========================================

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid timesheet ID.",
      });
    }

    // =========================================
    // VALIDATE APPROVAL STATUS
    // =========================================

    if (!["Approved", "Rejected"].includes(approvalStatus)) {
      return res.status(400).json({
        success: false,
        message:
          "Approval status must be Approved or Rejected.",
      });
    }

    // =========================================
    // VALIDATE AUDITOR ID
    // =========================================

    if (!isValidObjectId(auditorId)) {
      return res.status(401).json({
        success: false,
        message:
          "Auditor authentication details are missing.",
      });
    }

    // =========================================
    // VALIDATE COMPANY ID
    // =========================================

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company ID.",
      });
    }

    // =========================================
    // REJECTION REASON VALIDATION
    // =========================================

    if (
      approvalStatus === "Rejected" &&
      (
        typeof rejectionReason !== "string" ||
        !rejectionReason.trim()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required.",
      });
    }

    // =========================================
    // FIND TIMESHEET
    // =========================================

    const timesheet = await Timesheet.findOne({
      _id: id,
      companyId,
    });

    if (!timesheet) {
      return res.status(404).json({
        success: false,
        message: "Timesheet not found.",
      });
    }

    // =========================================
    // ONLY PENDING TIMESHEETS CAN BE AUDITED
    // =========================================

    if (timesheet.approvalStatus !== "Pending") {
      return res.status(403).json({
        success: false,
        message:
          "Only pending timesheets can be audited.",
      });
    }

    // =========================================
    // TASK COMPLETION VALIDATION
    // =========================================

    if (
      timesheet.taskStatus !== "Completed" ||
      !timesheet.startTime ||
      !timesheet.endTime ||
      timesheet.totalCompletionTime == null
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Timesheet cannot be audited until the task is completed.",
      });
    }

    // =========================================
    // FIND AUDITOR
    // =========================================

    const auditor = await Employee.findOne({
      _id: auditorId,
      companyId,
      status: "active",
    }).select("_id roleId companyId");

    if (!auditor) {
      return res.status(403).json({
        success: false,
        message:
          "You are not authorized to audit this timesheet.",
      });
    }

    // =========================================
    // FIND TIMESHEET EMPLOYEE
    // =========================================

    const timesheetEmployee = await Employee.findOne({
      _id: timesheet.employeeId,
      companyId,
    }).select("_id roleId companyId");

    if (!timesheetEmployee) {
      return res.status(404).json({
        success: false,
        message: "Timesheet employee not found.",
      });
    }

    // =========================================
    // FIND EMPLOYEE ROLE
    // =========================================

    const employeeRole = await Role.findOne({
      _id: timesheetEmployee.roleId,
      companyId,
    }).select("_id parentRoleId");

    if (!employeeRole) {
      return res.status(400).json({
        success: false,
        message:
          "Timesheet employee role not found.",
      });
    }

    // =========================================
    // FIND PARENT / GRANDPARENT ROLE
    // =========================================

    const parentRoleId = employeeRole.parentRoleId;

    let grandparentRoleId = null;

    if (parentRoleId) {
      const parentRole = await Role.findOne({
        _id: parentRoleId,
        companyId,
      }).select("_id parentRoleId");

      grandparentRoleId =
        parentRole?.parentRoleId || null;
    }

    // =========================================
    // AUTHORIZED AUDITOR ROLES
    // =========================================

    const allowedRoleIds = [
      parentRoleId,
      grandparentRoleId,
    ]
      .filter(Boolean)
      .map((roleId) => String(roleId));

    const auditorRoleId = auditor.roleId
      ? String(auditor.roleId)
      : null;

    if (
      !auditorRoleId ||
      !allowedRoleIds.includes(auditorRoleId)
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Only employees in the parent or grandparent role can audit this timesheet.",
      });
    }

    // =========================================
    // AUDIT TIMESHEET
    // =========================================

    timesheet.approvalStatus = approvalStatus;
    timesheet.auditedBy = auditor._id;

    // =========================================
    // REJECT TIMESHEET
    // =========================================

    if (approvalStatus === "Rejected") {
      const reason = rejectionReason.trim();

      timesheet.rejectionReason = reason;
      timesheet.rejectedBy = auditor._id;
      timesheet.rejectedAt = new Date();

      // REJECTION HISTORY

      if (!Array.isArray(timesheet.rejectionHistory)) {
        timesheet.rejectionHistory = [];
      }

      timesheet.rejectionHistory.push({
        reason,
        rejectedBy: auditor._id,
        rejectedAt: new Date(),
      });
    }

    // =========================================
    // APPROVE TIMESHEET
    // =========================================

    if (approvalStatus === "Approved") {
      timesheet.rejectionReason = "";
      timesheet.rejectedBy = null;
      timesheet.rejectedAt = null;
    }

    // =========================================
    // SAVE
    // =========================================

    await timesheet.save();

    return res.status(200).json({
      success: true,
      message: `Timesheet ${approvalStatus.toLowerCase()} successfully.`,
      timesheet,
    });
  } catch (error) {
    console.error("Audit Timesheet Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to audit timesheet.",
      error: error.message,
    });
  }
};

// =====================================================
// DAILY EFFICIENCY GRAPH — EMPLOYEE-WISE AVERAGE
// Rejected timesheets are excluded.
// =====================================================

export const getDailyEfficiencyGraph = async (req, res) => {
  try {
    if (!isAdminOrSuperAdmin(req) && !isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to view the efficiency graph.",
      });
    }

    const companyId = getCompanyId(req);

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "A valid company ID is required.",
      });
    }

    const { startDate, endDate } = req.query;

    if (
      !startDate ||
      !endDate ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide startDate and endDate in YYYY-MM-DD format.",
      });
    }

    const isValidDate = (date) => {
      const parsed = new Date(`${date}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date
      );
    };

    if (!isValidDate(startDate) || !isValidDate(endDate)) {
      return res.status(400).json({
        success: false,
        message: "Invalid date range.",
      });
    }

    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T00:00:00.000Z`);

    if (start > end) {
      return res.status(400).json({
        success: false,
        message: "endDate must be on or after startDate.",
      });
    }

    const endExclusive = new Date(end);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);

    const companyObjectId = new mongoose.Types.ObjectId(companyId);

    const employees = await Employee.find({
      companyId: companyObjectId,
    })
      .select("_id name empId")
      .sort({ name: 1 })
      .lean();

    const dailyData = await Timesheet.aggregate([
      {
        $match: {
          companyId: companyObjectId,

          approvalStatus: {
            $ne: "Rejected",
          },

          taskStatus: "Completed",

          startTime: {
            $gte: start,
            $lt: endExclusive,
          },

          efficiency: {
            $ne: null,
            $gte: 0,
          },

          employeeId: {
            $in: employees.map((employee) => employee._id),
          },
        },
      },
      {
        $group: {
          _id: {
            employeeId: "$employeeId",
            date: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: "$startTime",
                timezone: "UTC",
              },
            },
          },

          averageEfficiency: {
            $avg: "$efficiency",
          },

          totalTimesheets: {
            $sum: 1,
          },
        },
      },
      {
        $project: {
          _id: 0,
          employeeId: "$_id.employeeId",
          date: "$_id.date",

          averageEfficiency: {
            $round: ["$averageEfficiency", 2],
          },

          totalTimesheets: 1,
        },
      },
      {
        $sort: {
          date: 1,
        },
      },
    ]);

    // Generate every date in the selected range.
    const dates = [];

    for (
      let current = new Date(start);
      current < endExclusive;
      current.setUTCDate(current.getUTCDate() + 1)
    ) {
      dates.push(current.toISOString().slice(0, 10));
    }

    // Index daily values by employeeId + date.
    const efficiencyMap = new Map();

    for (const item of dailyData) {
      efficiencyMap.set(
        `${item.employeeId.toString()}_${item.date}`,
        item
      );
    }

    // Every employee gets one value for every date.
    const graphData = employees.map((employee) => ({
      employeeId: employee._id,
      employeeName: employee.name,
      empId: employee.empId,

      dailyEfficiency: dates.map((date) => {
        const item = efficiencyMap.get(
          `${employee._id.toString()}_${date}`
        );

        return {
          date,
          efficiency: item ? item.averageEfficiency : null,
          totalTimesheets: item ? item.totalTimesheets : 0,
        };
      }),
    }));

    return res.status(200).json({
      success: true,
      companyId,
      startDate,
      endDate,
      dates,
      count: graphData.length,
      graphData,
    });
  } catch (error) {
    console.error("Daily Efficiency Graph Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch daily efficiency graph.",
      error: error.message,
    });
  }
};
// =====================================================
// GET MY TIMESHEETS — LOGGED-IN EMPLOYEE ONLY
// =====================================================

export const getMyTimesheets = async (req, res) => {
  try {
    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "Only employees can access their own timesheets.",
      });
    }

    const employeeId = getEmployeeId(req);
    const companyId = req.user?.companyId;

    if (
      !isValidObjectId(employeeId) ||
      !isValidObjectId(companyId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee or company ID.",
      });
    }

    const dateResult = getTimesheetDateFilter(req.query);

    if (dateResult.error) {
      return res.status(400).json({
        success: false,
        message: dateResult.error,
      });
    }

    const matchQuery = {
      employeeId,
      companyId,
    };

    if (dateResult.filter) {
      matchQuery.date = dateResult.filter;
    }

    const timesheets = await Timesheet.find(matchQuery)
      .populate({
        path: "employeeId",
        select: "name empId roleId",
        populate: {
          path: "roleId",
          select: "roleName",
        },
      })
      .populate("projectId", "projectName projectCode")
      .populate("auditedBy", "name empId")
      .populate("rejectedBy", "name empId")
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: timesheets.length,
      timesheets,
    });
  } catch (error) {
    console.error("Get My Timesheets Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch your timesheets.",
      error: error.message,
    });
  }
};
// =====================================================
// GET COMPANY TIMESHEETS — SUPER ADMIN ONLY
// Supports day / week / month / custom date range
// =====================================================

export const getCompanyTimesheets = async (req, res) => {
  try {
    if (!isAdminOrSuperAdmin(req)) {
      return res.status(403).json({
        success: false,
        message: "Only Admin or Super Admin can access company timesheets.",
      });
    }

    const companyId =
      req.params.companyId ||
      req.companyId;

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "A valid company ID is required.",
      });
    }

    const dateResult = getTimesheetDateFilter(req.query);

    if (dateResult.error) {
      return res.status(400).json({
        success: false,
        message: dateResult.error,
      });
    }

    const matchQuery = {
      companyId,
    };

    if (dateResult.filter) {
      matchQuery.date = dateResult.filter;
    }

    const timesheets = await Timesheet.find(matchQuery)
      .populate({
        path: "employeeId",
        select: "name empId roleId",
        populate: {
          path: "roleId",
          select: "roleName",
        },
      })
      .populate("projectId", "projectName projectCode")
      .populate("auditedBy", "name empId")
      .populate("rejectedBy", "name empId")
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      companyId,
      period: req.query.period || "all",
      startDate: req.query.startDate || null,
      endDate: req.query.endDate || null,
      count: timesheets.length,
      timesheets,
    });
  } catch (error) {
    console.error("Get Company Timesheets Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch company timesheets.",
      error: error.message,
    });
  }
};
// =====================================================
// GET CHILD & GRANDCHILD TIMESHEETS FOR APPROVAL
// Only completed + pending timesheets
// =====================================================

export const getTimesheetsForApproval = async (req, res) => {
  try {
    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "Only employees can access approval timesheets.",
      });
    }

    const employeeId = getEmployeeId(req);
    const companyId = req.user?.companyId;

    if (
      !isValidObjectId(employeeId) ||
      !isValidObjectId(companyId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee or company ID.",
      });
    }

    // =========================================
    // GET LOGGED-IN EMPLOYEE
    // =========================================

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
      status: "active",
    }).select("_id name empId roleId");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Logged-in employee was not found.",
      });
    }

    if (!employee.roleId) {
      return res.status(403).json({
        success: false,
        hasApprovalAccess: false,
        message: "You do not have an assigned role.",
      });
    }

    // =========================================
    // GET ONLY DIRECT CHILD ROLES
    // =========================================

    const childRoles = await Role.find({
      companyId,
      parentRoleId: employee.roleId,
    })
      .select("_id roleName parentRoleId")
      .lean();

    // No child roles means no approval access.
    if (childRoles.length === 0) {
      return res.status(200).json({
        success: true,
        hasApprovalAccess: false,
        count: 0,
        childRoles: [],
        timesheets: [],
        message: "You do not have any child roles to approve.",
      });
    }

    const childRoleIds = childRoles.map(
      (role) => role._id
    );

    // =========================================
    // GET EMPLOYEES UNDER DIRECT CHILD ROLES ONLY
    // =========================================

    const subordinateEmployees = await Employee.find({
      companyId,
      roleId: {
        $in: childRoleIds,
      },
      status: "active",
    })
      .select("_id name empId roleId")
      .lean();

    const subordinateEmployeeIds = subordinateEmployees.map(
      (item) => item._id
    );

    if (subordinateEmployeeIds.length === 0) {
      return res.status(200).json({
        success: true,
        hasApprovalAccess: true,
        count: 0,
        childRoles,
        timesheets: [],
        message: "No employees found under your child roles.",
      });
    }

    // =========================================
    // GET PENDING + COMPLETED TIMESHEETS
    // =========================================

    const timesheets = await Timesheet.find({
      companyId,
      employeeId: {
        $in: subordinateEmployeeIds,
      },
      taskStatus: "Completed",
      approvalStatus: "Pending",
    })
      .populate({
        path: "employeeId",
        select: "name empId roleId",
        populate: {
          path: "roleId",
          select: "roleName parentRoleId",
        },
      })
      .populate("projectId", "projectName projectCode")
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      hasApprovalAccess: true,
      count: timesheets.length,
      childRoles,
      timesheets,
    });
  } catch (error) {
    console.error("Get Approval Timesheets Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch approval timesheets.",
      error: error.message,
    });
  }
};

// =====================================================
// EDIT TIMESHEET — EMPLOYEE
// Supports estimatedTime editing in all task statuses
// =====================================================

// =====================================================
// EDIT TIMESHEET — EMPLOYEE
// Consolidated Update + Edit Functionality
// Supports:
// - Estimated Time
// - Idle Time
// - Task Type
// - Project
// - Task
// - Description
// - Delay/Fast Remarks
// - Remarks Reason
// - Rejected Timesheet Resubmission
// - Efficiency Recalculation
// =====================================================

export const editTimesheet = async (req, res) => {
  try {
    const { id } = req.params;
    const { employeeId: bodyEmployeeId, field, value } = req.body;

    const employeeId = getEmployeeId(req);
    const companyId = getCompanyId(req);

    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "Only employees can edit timesheets.",
      });
    }

    if (
      bodyEmployeeId &&
      String(bodyEmployeeId) !== String(employeeId)
    ) {
      return res.status(403).json({
        success: false,
        message: "You cannot edit another employee's timesheet.",
      });
    }

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid timesheet ID.",
      });
    }

    const allowedFields = [
      "estimatedTime",
      "idleTime",
      "taskType",
      "projectId",
      "task",
      "description",
      "remarks.delayFast",
      "remarks.reason",
    ];

    if (!allowedFields.includes(field)) {
      return res.status(400).json({
        success: false,
        message: "This field cannot be edited.",
      });
    }

    const timesheet = await Timesheet.findOne({
      _id: id,
      employeeId,
      companyId,
    });

    if (!timesheet) {
      return res.status(404).json({
        success: false,
        message: "Timesheet not found.",
      });
    }

    if (timesheet.approvalStatus === "Approved") {
      return res.status(400).json({
        success: false,
        message: "Approved timesheets cannot be edited.",
      });
    }

    if (
      timesheet.taskStatus === "Completed" &&
      timesheet.approvalStatus !== "Rejected" &&
      Number(timesheet.resubmissionCount || 0) === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Completed timesheet cannot be edited.",
      });
    }

    if (
      field === "estimatedTime" ||
      field === "idleTime"
    ) {
      const numericValue = Number(value);

      if (!Number.isFinite(numericValue) || numericValue < 0) {
        return res.status(400).json({
          success: false,
          message: `${field} must be a valid non-negative number.`,
        });
      }

      timesheet.set(field, numericValue);
    } else if (field === "taskType") {
      if (!["Project", "Learning", "Training"].includes(value)) {
        return res.status(400).json({
          success: false,
          message: "Invalid task type.",
        });
      }

      timesheet.taskType = value;
    } else if (field === "projectId") {
      if (value) {
        if (!isValidObjectId(value)) {
          return res.status(400).json({
            success: false,
            message: "Invalid project ID.",
          });
        }

        const project = await Project.findOne({
          _id: value,
          companyId,
          status: "active",
        });

        if (!project) {
          return res.status(404).json({
            success: false,
            message: "Active project not found.",
          });
        }
      }

      timesheet.projectId = value || null;
    } else if (field === "task" || field === "description") {
      if (!String(value || "").trim()) {
        return res.status(400).json({
          success: false,
          message: `${field} cannot be empty.`,
        });
      }

      timesheet.set(field, String(value).trim());
    } else if (field === "remarks.delayFast") {
      timesheet.remarks = timesheet.remarks || {};
      timesheet.remarks.delayFast = value;
    } else if (field === "remarks.reason") {
      timesheet.remarks = timesheet.remarks || {};
      timesheet.remarks.reason = value;
    }

    if (field === "estimatedTime") {
      const calculated = calculateTaskTime(timesheet);

      if (calculated && typeof calculated === "object") {
        if (calculated.totalCompletionTime !== undefined) {
          timesheet.totalCompletionTime =
            calculated.totalCompletionTime;
        }

        if (calculated.efficiency !== undefined) {
          timesheet.efficiency = calculated.efficiency;
        }
      }
    }

    await timesheet.save();
    await syncTaskAllocationFields(timesheet);

    return res.status(200).json({
      success: true,
      message: "Timesheet updated successfully.",
      timesheet,
    });
  } catch (error) {
    console.error("Edit Timesheet Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update timesheet.",
      error: error.message,
    });
  }
};



// =====================================================
// GET MY TIMESHEET WEEKLY STATUS — LAST 8 WEEKS
// Draft / Submitted / Rejected / Approved
// =====================================================


// =====================================================
// GET MY TIMESHEET WEEKLY STATUS — LAST 8 WEEKS
// Approved / Rejected / Pending / Updated Pending
// Incomplete tasks are excluded.
// =====================================================

export const getMyTimesheetWeeklyStatus = async (req, res) => {
  try {
    // =========================================
    // AUTHENTICATION
    // =========================================

    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message:
          "Only employees can access their weekly timesheet status.",
      });
    }

    const employeeId = getEmployeeId(req);
    const companyId = req.user?.companyId;

    if (
      !isValidObjectId(employeeId) ||
      !isValidObjectId(companyId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee or company ID.",
      });
    }

    // =========================================
    // CURRENT DATE — ASIA/KOLKATA
    // =========================================

    const todayString = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const today = new Date(
      `${todayString}T00:00:00.000Z`
    );

    // =========================================
    // CURRENT WEEK START — MONDAY
    // =========================================

    const currentWeekStart = new Date(today);

    const day = currentWeekStart.getUTCDay();

    const difference = day === 0 ? -6 : 1 - day;

    currentWeekStart.setUTCDate(
      currentWeekStart.getUTCDate() + difference
    );

    // =========================================
    // LAST 8 WEEKS INCLUDING CURRENT WEEK
    // =========================================

    const startDate = new Date(currentWeekStart);

    startDate.setUTCDate(
      startDate.getUTCDate() - 7 * 7
    );

    const endDate = new Date(currentWeekStart);

    endDate.setUTCDate(
      endDate.getUTCDate() + 7
    );

    // =========================================
    // FETCH EMPLOYEE TIMESHEETS
    // =========================================

    const timesheets = await Timesheet.find({
      employeeId,
      companyId,
      date: {
        $gte: startDate,
        $lt: endDate,
      },
    })
      .select(
        "_id date taskStatus approvalStatus rejectionHistory taskType projectId createdAt"
      )
      .populate(
        "projectId",
        "projectName projectCode"
      )
      .sort({
        date: -1,
        createdAt: -1,
      })
      .lean();

    // =========================================
    // CLASSIFY TIMESHEET STATUS
    // =========================================

    const getTimesheetStatus = (timesheet) => {
      // Approved
      if (timesheet.approvalStatus === "Approved") {
        return "Approved";
      }

      // Rejected
      if (timesheet.approvalStatus === "Rejected") {
        return "Rejected";
      }

      // Updated Pending
      // Pending + at least one previous rejection
      if (
        timesheet.approvalStatus === "Pending" &&
        Array.isArray(timesheet.rejectionHistory) &&
        timesheet.rejectionHistory.length > 0
      ) {
        return "Updated Pending";
      }

      // Normal Pending
      if (timesheet.approvalStatus === "Pending") {
        return "Pending";
      }

      return null;
    };

    // =========================================
    // INITIALIZE LAST 8 WEEKS
    // =========================================

    const weeks = [];

    for (let i = 0; i < 8; i++) {
      const weekStart = new Date(startDate);

      weekStart.setUTCDate(
        weekStart.getUTCDate() + i * 7
      );

      const weekEnd = new Date(weekStart);

      weekEnd.setUTCDate(
        weekEnd.getUTCDate() + 7
      );

      weeks.push({
        weekStart,
        weekEnd,

        weekLabel: `Week of ${weekStart.toLocaleDateString(
          "en-GB",
          {
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          }
        )}`,

        status: "No timesheets",

        counts: {
          approved: 0,
          rejected: 0,
          pending: 0,
          updatedPending: 0,
        },

        totalTimesheets: 0,

        timesheets: [],
      });
    }

    // =========================================
    // GROUP TIMESHEETS BY WEEK
    // =========================================

    for (const timesheet of timesheets) {
      if (!timesheet.date) continue;

      // Incomplete tasks are excluded completely.
      if (timesheet.taskStatus !== "Completed") {
        continue;
      }

      const status = getTimesheetStatus(timesheet);

      if (!status) continue;

      const timesheetDate = new Date(timesheet.date);

      const weekIndex = Math.floor(
        (
          timesheetDate.getTime() -
          startDate.getTime()
        ) /
          (7 * 24 * 60 * 60 * 1000)
      );

      if (weekIndex < 0 || weekIndex >= 8) {
        continue;
      }

      const week = weeks[weekIndex];

      week.timesheets.push({
        ...timesheet,
        weeklyStatus: status,
      });

      // Update counts
      const countKey = {
        Approved: "approved",
        Rejected: "rejected",
        Pending: "pending",
        "Updated Pending": "updatedPending",
      }[status];

      week.counts[countKey]++;

      week.totalTimesheets++;
    }

    // =========================================
    // DETERMINE WEEKLY STATUS
    // =========================================

    for (const week of weeks) {
      const counts = week.counts;

      if (week.totalTimesheets === 0) {
        week.status = "No timesheets";
      } else if (counts.rejected > 0) {
        week.status = "Rejected";
      } else if (counts.updatedPending > 0) {
        week.status = "Updated Pending";
      } else if (counts.pending > 0) {
        week.status = "Pending";
      } else {
        week.status = "Approved";
      }
    }

    // =========================================
    // OVERALL SUMMARY — LAST 8 WEEKS
    // =========================================

    const summary = {
      totalTimesheets: 0,
      approved: 0,
      rejected: 0,
      pending: 0,
      updatedPending: 0,
    };

    for (const week of weeks) {
      summary.approved += week.counts.approved;
      summary.rejected += week.counts.rejected;
      summary.pending += week.counts.pending;
      summary.updatedPending +=
        week.counts.updatedPending;
    }

    summary.totalTimesheets =
      summary.approved +
      summary.rejected +
      summary.pending +
      summary.updatedPending;

    // =========================================
    // RESPONSE
    // =========================================

    return res.status(200).json({
      success: true,

      period: "Last 8 weeks",

      startDate: startDate.toISOString().slice(0, 10),

      endDate: new Date(
        endDate.getTime() - 1
      )
        .toISOString()
        .slice(0, 10),

      summary,

      weeks: weeks.map((week) => ({
        weekStart: week.weekStart
          .toISOString()
          .slice(0, 10),

        weekEnd: new Date(
          week.weekEnd.getTime() - 1
        )
          .toISOString()
          .slice(0, 10),

        weekLabel: week.weekLabel,

        status: week.status,

        counts: week.counts,

        totalTimesheets: week.totalTimesheets,

        timesheets: week.timesheets,
      })),
    });
  } catch (error) {
    console.error(
      "Weekly Timesheet Status Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to fetch weekly timesheet status.",
      error: error.message,
    });
  }
};

export const respondToRejection = async (req, res) => {
  try {
    const { id } = req.params;
    const { response, reason, taskType, task, description, estimatedTime, startTime, endTime } = req.body;

    const employeeId = getEmployeeId(req);
    const companyId = getCompanyId(req);

    // =========================================
    // AUTHENTICATION
    // =========================================

    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "Only employees can respond to rejection.",
      });
    }

    if (
      !isValidObjectId(employeeId) ||
      !isValidObjectId(companyId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication details are missing.",
      });
    }

    // =========================================
    // VALIDATE TIMESHEET ID
    // =========================================

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid timesheet ID.",
      });
    }

    // =========================================
    // VALIDATE RESPONSE
    // =========================================

    if (!["Accepted", "Disagreed"].includes(response)) {
      return res.status(400).json({
        success: false,
        message: "Response must be Accepted or Disagreed.",
      });
    }

    // =========================================
    // FIND TIMESHEET
    // =========================================

    const timesheet = await Timesheet.findOne({
      _id: id,
      employeeId,
      companyId,
    });

    if (!timesheet) {
      return res.status(404).json({
        success: false,
        message: "Timesheet not found.",
      });
    }

    if (timesheet.approvalStatus !== "Rejected") {
      return res.status(400).json({
        success: false,
        message: "Only rejected timesheets can be submitted again.",
      });
    }

    // =========================================
    // ACCEPTED — UPDATE FOUR FIELDS TOGETHER
    // =========================================

    if (response === "Accepted") {
      const allowedTaskTypes = [
        "Project",
        "Learning",
        "Training",
      ];

      const allowedTasks = [
        "Testing",
        "Development",
        "Learning",
        "Graphics",
        "Management",
        "Meeting",
      ];

      // Task Type validation
      if (!allowedTaskTypes.includes(taskType)) {
        return res.status(400).json({
          success: false,
          message: "Invalid task type.",
        });
      }

      // Task / Module validation
      if (!allowedTasks.includes(task)) {
        return res.status(400).json({
          success: false,
          message: "Invalid task or module.",
        });
      }

      // Description validation
      if (
        typeof description !== "string" ||
        !description.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Description cannot be empty.",
        });
      }

      // Estimated Time validation
      // Stored in minutes
      const estimatedMinutes = getMinutes(estimatedTime);

      if (
        estimatedMinutes === null ||
        estimatedMinutes <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Estimated time must be a positive number of minutes.",
        });
      }
      // =====================================
// START TIME & END TIME VALIDATION
// =====================================

const parsedStartTime = new Date(startTime);
const parsedEndTime = new Date(endTime);

if (
  !startTime ||
  !endTime ||
  Number.isNaN(parsedStartTime.getTime()) ||
  Number.isNaN(parsedEndTime.getTime())
) {
  return res.status(400).json({
    success: false,
    message: "Valid start time and end time are required.",
  });
}

if (parsedEndTime <= parsedStartTime) {
  return res.status(400).json({
    success: false,
    message: "End time must be after start time.",
  });
}

      // =====================================
      // UPDATE ALL FOUR FIELDS
      // =====================================

      timesheet.taskType = taskType;
      timesheet.task = task;
      timesheet.description = description.trim();
      timesheet.estimatedTime = estimatedMinutes;
      timesheet.startTime = parsedStartTime;
      timesheet.endTime = parsedEndTime;

      // =====================================
      // RECALCULATE TIME / EFFICIENCY
      // =====================================

      try {
        calculateTaskTime(timesheet);
      } catch (error) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      // =====================================
      // EMPLOYEE RESPONSE HISTORY
      // =====================================

      if (!Array.isArray(timesheet.employeeResponseHistory)) {
        timesheet.employeeResponseHistory = [];
      }

      timesheet.employeeResponseHistory.push({
        response: "Accepted",
        reason: "",
        respondedAt: new Date(),
      });
    }

    // =========================================
    // DISAGREED — EXISTING FUNCTIONALITY
    // =========================================

    if (response === "Disagreed") {
      const explanation = String(reason || "").trim();

      if (!explanation) {
        return res.status(400).json({
          success: false,
          message: "Please enter your explanation.",
        });
      }

      if (!Array.isArray(timesheet.employeeResponseHistory)) {
        timesheet.employeeResponseHistory = [];
      }

      timesheet.employeeResponseHistory.push({
        response: "Disagreed",
        reason: explanation,
        respondedAt: new Date(),
      });
    }

    // =========================================
    // RESUBMIT TIMESHEET
    // =========================================

    timesheet.approvalStatus = "Pending";
    timesheet.auditedBy = null;

    timesheet.rejectionReason = "";
    timesheet.rejectedBy = null;
    timesheet.rejectedAt = null;

    timesheet.resubmissionCount =
      Number(timesheet.resubmissionCount || 0) + 1;

    // =========================================
    // SAVE
    // =========================================

    await timesheet.save();
    await syncTaskAllocationFields(timesheet);

    return res.status(200).json({
      success: true,
      message:
        response === "Accepted"
          ? "All four fields updated and timesheet resubmitted successfully."
          : "Explanation submitted and timesheet resubmitted successfully.",
      timesheet,
    });
  } catch (error) {
    console.error("Respond To Rejection Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to submit response.",
      error: error.message,
    });
  }
};

export const syncCompletedDrafts = async (req, res) => {
  try {
    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "Only employees can sync timesheet drafts.",
      });
    }

    const companyId = req.user?.companyId;
    const employeeId = getEmployeeId(req);

    if (
      !isValidObjectId(companyId) ||
      !isValidObjectId(employeeId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication details are missing.",
      });
    }

    const { drafts } = req.body;

    if (!Array.isArray(drafts)) {
      return res.status(400).json({
        success: false,
        message: "Drafts must be provided as an array.",
      });
    }

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found.",
      });
    }

    const savedClientTimesheetIds = [];
    const failedDrafts = [];

    // Prevent duplicate IDs in the response.
    const savedIdSet = new Set();

    const addSavedId = (id) => {
      if (id && !savedIdSet.has(String(id))) {
        savedIdSet.add(String(id));
        savedClientTimesheetIds.push(String(id));
      }
    };

    for (const draft of drafts) {
      const clientTimesheetId = draft?.clientTimesheetId;

      try {
        if (
          !clientTimesheetId ||
          typeof clientTimesheetId !== "string"
        ) {
          throw new Error("Invalid clientTimesheetId.");
        }

        // 1. First check every matching record for this employee
        // in the Main Timesheet model.
        const existing = await Timesheet.findOne({
          companyId,
          employeeId: employee._id,
          clientTimesheetId,
        });

        // 2. Already exists: return ID for Redux cleanup.
        if (existing) {
          addSavedId(clientTimesheetId);
          continue;
        }

        // 3. Only new records need completed-task validation.
        if (draft.taskStatus !== "Completed") {
          throw new Error("Only completed tasks can be synced.");
        }

        if (
          !isValidObjectId(draft.projectId) ||
          !draft.task ||
          !draft.description?.trim()
        ) {
          throw new Error("Required task details are missing.");
        }

        const project = await Project.findOne({
          _id: draft.projectId,
          companyId,
        });

        if (!project) {
          throw new Error("Project not found in this company.");
        }

        const allowedTaskTypes = [
          "Project",
          "Learning",
          "Training",
        ];

        const allowedTasks = [
          "Testing",
          "Development",
          "Learning",
          "Graphics",
          "Management",
          "Meeting",
        ];

        if (!allowedTaskTypes.includes(draft.taskType)) {
          throw new Error("Invalid task type.");
        }

        if (!allowedTasks.includes(draft.task)) {
          throw new Error("Invalid task.");
        }

        const estimatedTime = Number(draft.estimatedTime);
        const idleTime = Number(draft.idleTime ?? 0);
        const totalCompletionTime = Number(
          draft.totalCompletionTime
        );

        if (
          !Number.isFinite(estimatedTime) ||
          estimatedTime <= 0 ||
          !Number.isFinite(idleTime) ||
          idleTime < 0 ||
          !Number.isFinite(totalCompletionTime) ||
          totalCompletionTime < 0
        ) {
          throw new Error("Invalid task time values.");
        }

        const startTime = new Date(draft.startTime);
        const endTime = new Date(draft.endTime);
        const date = new Date(draft.date);

        if (
          !draft.startTime ||
          !draft.endTime ||
          Number.isNaN(startTime.getTime()) ||
          Number.isNaN(endTime.getTime()) ||
          Number.isNaN(date.getTime()) ||
          endTime < startTime
        ) {
          throw new Error("Invalid task date or time.");
        }

        let breakTime = null;

        if (draft.breakTime) {
          const breakStart = new Date(
            draft.breakTime.startTime
          );

          const breakEnd = draft.breakTime.endTime
            ? new Date(draft.breakTime.endTime)
            : null;

          if (
            Number.isNaN(breakStart.getTime()) ||
            (breakEnd && Number.isNaN(breakEnd.getTime()))
          ) {
            throw new Error("Invalid break time.");
          }

          breakTime = {
            startTime: breakStart,
            endTime: breakEnd,
            duration:
              draft.breakTime.duration == null
                ? null
                : Number(draft.breakTime.duration),
          };
        }

        const estimatedError =
          draft.estimatedError == null
            ? null
            : Number(draft.estimatedError);

        const efficiency =
          draft.efficiency == null
            ? null
            : Number(draft.efficiency);

        if (
          (estimatedError !== null &&
            !Number.isFinite(estimatedError)) ||
          (efficiency !== null &&
            (!Number.isFinite(efficiency) || efficiency < 0))
        ) {
          throw new Error("Invalid efficiency or error value.");
        }

        // 4. Save new record in Main Timesheet model.
        await Timesheet.create({
          companyId,
          employeeId: employee._id,
          clientTimesheetId,

          taskType: draft.taskType,
          projectId: project._id,
          task: draft.task,
          description: draft.description.trim(),

          date,
          estimatedTime,
          totalCompletionTime,
          idleTime,
          estimatedError,

          startTime,
          endTime,
          breakTime,

          efficiency,
          taskStatus: "Completed",
          approvalStatus: "Pending",
        });

        // 5. Successfully saved: return ID for Redux cleanup.
        addSavedId(clientTimesheetId);

      } catch (error) {
        // Handle duplicate-key error from simultaneous requests.
        if (error.code === 11000 && clientTimesheetId) {
          const existing = await Timesheet.findOne({
            companyId,
            employeeId: employee._id,
            clientTimesheetId,
          });

          if (existing) {
            addSavedId(clientTimesheetId);
            continue;
          }
        }

        failedDrafts.push({
          clientTimesheetId,
          message: error.message,
        });
      }
    }

    return res.status(failedDrafts.length ? 207 : 200).json({
      success: failedDrafts.length === 0,

      message: failedDrafts.length
        ? "Some completed drafts could not be synced."
        : "Completed drafts synced successfully.",

      savedClientTimesheetIds,
      failedDrafts,
    });

  } catch (error) {
    console.error("Sync Completed Drafts Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to sync completed timesheet drafts.",
    });
  }
};

// =====================================================
// EMPLOYEE-WISE DAILY WORKING HOURS & STATUS
// Dynamic Date Range - Frontend Controlled
// No Backend Default Date
// Includes Approved + Pending Timesheets
// Excludes Rejected Timesheets
// Timezone: Asia/Kolkata
// =====================================================
export const getLastWeekEmployeeWorkSummary = async (req, res) => {
  try {
    // =========================================
    // AUTHENTICATION
    // =========================================

    if (!isAdminOrSuperAdmin(req) && !isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to view this report.",
      });
    }

    const companyId = getCompanyId(req);

    if (!isValidObjectId(companyId)) {
      return res.status(400).json({
        success: false,
        message: "A valid company ID is required.",
      });
    }

    // =========================================
    // IST DATE HELPERS
    // =========================================

    const getISTDateString = (date) => {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(date);

      const values = {};

      parts.forEach((part) => {
        values[part.type] = part.value;
      });

      return `${values.year}-${values.month}-${values.day}`;
    };

    const isValidDateString = (value) => {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
      ) {
        return false;
      }

      const date = new Date(`${value}T00:00:00.000Z`);

      return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    };

    // Convert IST midnight to UTC
    const getISTBoundaryUTC = (dateString) => {
      return new Date(
        new Date(`${dateString}T00:00:00.000Z`).getTime() -
          330 * 60000
      );
    };

    // =========================================
    // GET DATE RANGE FROM FRONTEND
    // NO BACKEND DEFAULT DATE
    // =========================================

    const {
      startDate: selectedStartDate,
      endDate: selectedEndDate,
    } = req.query;

    if (!selectedStartDate || !selectedEndDate) {
      return res.status(400).json({
        success: false,
        message: "Both startDate and endDate are required.",
      });
    }

    // =========================================
    // VALIDATE DATE RANGE
    // =========================================

    if (
      !isValidDateString(selectedStartDate) ||
      !isValidDateString(selectedEndDate)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format. Use YYYY-MM-DD.",
      });
    }

    if (selectedStartDate > selectedEndDate) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be after end date.",
      });
    }

    // =========================================
    // GENERATE SELECTED DATES
    // INCLUSIVE START AND END DATE
    // =========================================

    const dates = [];

    const rangeStart = new Date(
      `${selectedStartDate}T00:00:00.000Z`
    );

    const rangeEnd = new Date(
      `${selectedEndDate}T00:00:00.000Z`
    );

    for (
      let currentDate = new Date(rangeStart);
      currentDate <= rangeEnd;
      currentDate.setUTCDate(currentDate.getUTCDate() + 1)
    ) {
      dates.push(
        currentDate.toISOString().slice(0, 10)
      );
    }

    // =========================================
    // CONVERT IST DATE RANGE TO UTC
    // =========================================

    const startDate = getISTBoundaryUTC(
      selectedStartDate
    );

    const nextDay = new Date(rangeEnd);

    nextDay.setUTCDate(nextDay.getUTCDate() + 1);

    const endDate = getISTBoundaryUTC(
      nextDay.toISOString().slice(0, 10)
    );

    const companyObjectId = new mongoose.Types.ObjectId(
      companyId
    );

    // =========================================
    // GET ALL COMPANY EMPLOYEES
    // =========================================

    const employees = await Employee.find({
      companyId: companyObjectId,
    })
      .select("_id name empId roleId")
      .populate("roleId", "roleName")
      .sort({ name: 1 })
      .lean();

    // =========================================
    // GET COMPANY HOLIDAYS
    // =========================================

    const holidays = await Holiday.find({
      companyId: companyObjectId,

      date: {
        $gte: startDate,
        $lt: endDate,
      },
    })
      .select("holidayName date holidayType")
      .lean();

    // =========================================
    // CREATE HOLIDAY MAP
    // =========================================

    const holidayMap = new Map();

    for (const holiday of holidays) {
      const holidayDate = getISTDateString(
        new Date(holiday.date)
      );

      let holidayLabel = "Holiday";

      if (holiday.holidayType === "Government") {
        holidayLabel = "Govt Holiday";
      } else if (holiday.holidayType === "Company") {
        holidayLabel = "Company Holiday";
      }

      holidayMap.set(holidayDate, {
        holidayName: holiday.holidayName,
        holidayType: holiday.holidayType,
        label: holidayLabel,
      });
    }

    // =========================================
    // GET ALL COMPLETED TIMESHEETS
    // APPROVED + PENDING
    // REJECTED EXCLUDED
    // =========================================

    const timesheets = await Timesheet.find({
      companyId: companyObjectId,

      taskStatus: "Completed",

      approvalStatus: {
        $in: ["Approved", "Pending"],
      },

      startTime: {
        $gte: startDate,
        $lt: endDate,
      },

      endTime: {
        $exists: true,
        $ne: null,
      },
    })
      .select(
        "employeeId startTime endTime breakTime.duration approvalStatus"
      )
      .lean();

    // =========================================
    // GROUP TIMESHEETS BY EMPLOYEE + IST DATE
    // =========================================

    const summaryMap = new Map();

    const getEmployeeDateKey = (employeeId, date) =>
      `${employeeId}_${date}`;

    for (const timesheet of timesheets) {
      const employeeId = String(timesheet.employeeId);

      const date = getISTDateString(
        new Date(timesheet.startTime)
      );

      const startTime = new Date(
        timesheet.startTime
      ).getTime();

      const endTime = new Date(
        timesheet.endTime
      ).getTime();

      if (
        !Number.isFinite(startTime) ||
        !Number.isFinite(endTime) ||
        endTime < startTime
      ) {
        continue;
      }

      // =======================================
      // GET BREAK DURATION IN MINUTES
      // FROM TIMESHEET MODEL
      // =======================================

      const breakMinutes = Math.max(
        0,
        Number(timesheet.breakTime?.duration) || 0
      );

      const breakDuration = breakMinutes * 60000;

      // =======================================
      // WORKING TIME = END - START - BREAK
      // =======================================

      const workingMilliseconds = Math.max(
        0,
        endTime - startTime - breakDuration
      );

      const key = getEmployeeDateKey(
        employeeId,
        date
      );

      if (!summaryMap.has(key)) {
        summaryMap.set(key, {
          totalWorkingMilliseconds: 0,
          totalBreakMinutes: 0,
          totalTimesheets: 0,
          pendingCount: 0,
          approvedCount: 0,
        });
      }

      const item = summaryMap.get(key);

      item.totalWorkingMilliseconds +=
        workingMilliseconds;

      item.totalBreakMinutes += breakMinutes;

      item.totalTimesheets++;

      if (timesheet.approvalStatus === "Pending") {
        item.pendingCount++;
      }

      if (timesheet.approvalStatus === "Approved") {
        item.approvedCount++;
      }
    }

    // =========================================
    // BUILD EMPLOYEE-WISE DAILY REPORT
    // =========================================

    const employeeSummary = employees.map((employee) => {
      const dailySummary = dates.map((date) => {
        const key = getEmployeeDateKey(
          String(employee._id),
          date
        );

        const item = summaryMap.get(key);

        // =====================================
        // NO TIMESHEETS
        // CHECK HOLIDAY
        // =====================================

        if (!item) {
          const holiday = holidayMap.get(date);

          if (holiday) {
            return {
              date,
              workingHours: holiday.label,
              workingMinutes: holiday.label,
              totalBreakMinutes: 0,
              totalTimesheets: 0,
              pendingCount: 0,
              approvedCount: 0,
              status: holiday.label,
              holidayName: holiday.holidayName,
              holidayType: holiday.holidayType,
            };
          }

          return {
            date,
            workingHours: 0,
            workingMinutes: 0,
            totalBreakMinutes: 0,
            totalTimesheets: 0,
            pendingCount: 0,
            approvedCount: 0,
            status: "No Timesheets",
          };
        }

        // =====================================
        // NORMAL WORKING DAY
        // =====================================

        const workingMinutes = Math.round(
          item.totalWorkingMilliseconds / 60000
        );

        const workingHours = Number(
          (
            item.totalWorkingMilliseconds / 3600000
          ).toFixed(2)
        );

        const totalBreakMinutes = Math.round(
          item.totalBreakMinutes
        );

        const status =
          item.pendingCount > 0
            ? "Pending"
            : "Approved";

        return {
          date,
          workingHours,
          workingMinutes,
          totalBreakMinutes,
          totalTimesheets: item.totalTimesheets,
          pendingCount: item.pendingCount,
          approvedCount: item.approvedCount,
          status,
        };
      });

      // =====================================
      // EMPLOYEE TOTAL WORKING TIME
      // =====================================

      const totalWorkingMinutes = dailySummary.reduce(
        (total, day) => {
          return (
            total +
            (typeof day.workingMinutes === "number"
              ? day.workingMinutes
              : 0)
          );
        },
        0
      );

      return {
        employeeId: employee._id,
        employeeName: employee.name,
        empId: employee.empId,
        role: employee.roleId?.roleName || "",
        dailySummary,
        totalWorkingMinutes,

        totalWorkingHours: Number(
          (totalWorkingMinutes / 60).toFixed(2)
        ),
      };
    });

    // =========================================
    // RESPONSE
    // =========================================

    return res.status(200).json({
      success: true,

      message:
        "Employee work summary fetched successfully.",

      period: `${selectedStartDate} to ${selectedEndDate}`,

      timezone: "Asia/Kolkata",

      startDate: selectedStartDate,
      endDate: selectedEndDate,

      dates,

      totalEmployees: employeeSummary.length,

      employeeSummary,
    });

  } catch (error) {
    console.error(
      "Employee Work Summary Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to fetch employee work summary.",
      error: error.message,
    });
  }
};

// =============================================
// SAVE COMPLETED TASK TO TEMPORARY COLLECTION
// =============================================
export const saveCompletedDraftForAutoSync = async (
  req,
  res
) => {
  try {
    if (!isEmployee(req)) {
      return res.status(403).json({
        success: false,
        message: "Only employees can save completed drafts.",
      });
    }

    const companyId = req.user?.companyId;
    const employeeId = getEmployeeId(req);

    if (
      !isValidObjectId(companyId) ||
      !isValidObjectId(employeeId)
    ) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication details are missing.",
      });
    }

    const { draft } = req.body;

    if (
      !draft ||
      draft.taskStatus !== "Completed" ||
      !draft.clientTimesheetId
    ) {
      return res.status(400).json({
        success: false,
        message: "Only completed drafts can be saved.",
      });
    }

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found.",
      });
    }

    await CompletedTimesheetDraft.findOneAndUpdate(
      {
        companyId,
        employeeId: employee._id,
        clientTimesheetId: draft.clientTimesheetId,
      },
      {
        $set: {
          draft,
        },
        $setOnInsert: {
          companyId,
          employeeId: employee._id,
          clientTimesheetId: draft.clientTimesheetId,
        },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
      }
    );

    return res.status(200).json({
      success: true,
      message: "Completed draft saved for automatic sync.",
    });
  } catch (error) {
    console.error("Save Completed Draft Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to save completed draft.",
    });
  }
};

export const deleteTimesheet = async (req, res) => {
  try {
    const { id } = req.params;

    const employeeId =
      req.user?._id ||
      req.user?.employeeId ||
      req.user?.id;

    const companyId = req.user?.companyId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid timesheet ID.",
      });
    }

    if (!employeeId || !companyId) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication required.",
      });
    }

    const deletedTimesheet = await Timesheet.findOneAndDelete({
      _id: id,
      employeeId,
      companyId,
    });

    if (!deletedTimesheet) {
      return res.status(404).json({
        success: false,
        message: "Timesheet not found or you are not authorized to delete it.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Timesheet deleted successfully.",
      deletedTimesheetId: deletedTimesheet._id,
    });
  } catch (error) {
    console.error("Delete Timesheet Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete timesheet.",
    });
  }
};

export const getEscalatedTimesheets = async (req, res) => {
  try {
    // Logged-in employee details from employeeAuth middleware
    const { id, companyId, roleId } = req.user;

    if (!id || !companyId || !roleId) {
      return res.status(401).json({
        success: false,
        message: "Invalid employee authentication data.",
      });
    }

    // Fetch escalated pending timesheets assigned to this employee's role
    const timesheets = await Timesheet.find({
      companyId,
      isEscalated: true,
      escalatedToRoleId: roleId,
      taskStatus: "Completed",
      approvalStatus: "Pending",
    })
      .populate({
  path: "employeeId",
  populate: {
    path: "roleId",
    select: "roleName",
  },
})
      .populate("projectId")
      .sort({ escalatedAt: -1 });

    return res.status(200).json({
      success: true,
      count: timesheets.length,
      timesheets,
    });
  } catch (error) {
    console.error("Get escalated timesheets error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch escalated timesheets",
      error: error.message,
    });
  }
};