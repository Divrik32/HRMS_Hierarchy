import mongoose from "mongoose";
import LeaveRequest from "../models/LeaveRequest.js";
import LeaveBalance from "../models/LeaveBalance.js";
import Employee from "../models/Employee.js";
import Role from "../models/Role.js";
import CompOff from "../models/CompOff.js";
import Holiday from "../models/Holiday.js";
import {
  getId,
  getCurrentUserId,
  getCompanyId,
  isSuperAdmin,
  sendError,
  normalizeDate,
  isHR,
  getRoleDetails,
  getBalanceField,
  roundDays,
  normalizeLeaveBreakdown,
  getRequestLeaveBreakdown,
  getPaidLeaveBreakdown,
  getCompOffDays,
  getUnpaidLeaveDays,
  validateLeaveBreakdownTotal,
  normalizeDailyBreakdown,
  reserveCompOffBalance,
  restoreCompOffBalance,
  recordApprovedCompOffUsage,
  getApproverInfo,
  canSuperAdminApprove,
  getMyLeaveBalanceData,
} from "../services/leaveBusinessLogics.js";


// =====================================================
// CREATE LEAVE REQUEST
// All employees including HR.
// Comp-Off is applied through the same Leave Application.
// =====================================================


export const createLeaveRequest = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const employeeId = getCurrentUserId(req);
    const companyId = getCompanyId(req);

    const {
      leaveType,
      isUnpaidLeave = false,
      leaveDates,
      reason,
      documents = [],
    } = req.body;

    // =========================================
    // AUTHENTICATION VALIDATION
    // =========================================

    if (!employeeId || !companyId) {
      return sendError(
        res,
        401,
        "Employee authentication information missing."
      );
    }

    // =========================================
    // BASIC VALIDATION
    // =========================================

    const allowedLeaveTypes = [
      "Casual Leave",
      "Sick Leave",
      "Paid Leave",
      "Comp-Off",
    ];

    if (
      leaveType &&
      !allowedLeaveTypes.includes(leaveType)
    ) {
      return sendError(res, 400, "Invalid leave type.");
    }

    if (typeof isUnpaidLeave !== "boolean") {
      return sendError(
        res,
        400,
        "Invalid unpaid leave selection."
      );
    }

    if (!leaveType && isUnpaidLeave !== true) {
      return sendError(
        res,
        400,
        "Please select a leave type or apply for unpaid leave."
      );
    }

    if (!reason?.trim()) {
      return sendError(res, 400, "Leave reason is required.");
    }

    if (!Array.isArray(leaveDates) || leaveDates.length === 0) {
      return sendError(
        res,
        400,
        "Please select at least one leave date."
      );
    }

    // =========================================
    // OPTIONAL DOCUMENT VALIDATION
    // =========================================

    if (!Array.isArray(documents)) {
      return sendError(
        res,
        400,
        "Documents must be an array."
      );
    }

    const normalizedDocuments = [];

    for (const document of documents) {
      if (
        !document ||
        typeof document !== "object" ||
        typeof document.fileUrl !== "string" ||
        !document.fileUrl.trim()
      ) {
        return sendError(
          res,
          400,
          "Invalid document information."
        );
      }

      normalizedDocuments.push({
        fileName: String(document.fileName || "").trim(),
        fileUrl: document.fileUrl.trim(),
        fileType: String(document.fileType || "").trim(),
        uploadedAt: document.uploadedAt
          ? new Date(document.uploadedAt)
          : new Date(),
      });
    }

    // =========================================
    // NORMALIZE AND VALIDATE SELECTED DATES
    // =========================================

    const normalizedLeaveDates = [];
    const selectedDates = new Set();

    for (const item of leaveDates) {
      if (!item?.date || !item?.dayType) {
        return sendError(
          res,
          400,
          "Invalid leave date selection."
        );
      }

      if (!["Full Day", "Half Day"].includes(item.dayType)) {
        return sendError(
          res,
          400,
          "Day type must be Full Day or Half Day."
        );
      }

      const date = normalizeDate(item.date);

      if (!date) {
        return sendError(res, 400, "Invalid leave date.");
      }

      const dateKey = date.toISOString().split("T")[0];

      if (selectedDates.has(dateKey)) {
        return sendError(
          res,
          400,
          "Duplicate leave dates are not allowed."
        );
      }

      selectedDates.add(dateKey);

      normalizedLeaveDates.push({
        date,
        dayType: item.dayType,
      });
    }

    normalizedLeaveDates.sort(
      (a, b) => a.date - b.date
    );

    // =========================================
    // CALCULATE TOTAL LEAVE DAYS
    // =========================================

    const totalDays = normalizedLeaveDates.reduce(
      (total, item) =>
        total + (item.dayType === "Full Day" ? 1 : 0.5),
      0
    );

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
    });

    if (!employee) {
      return sendError(res, 404, "Employee not found.");
    }

    // =========================================
    // GET BALANCE FIELD
    // =========================================

    let balanceField = null;

    if (leaveType) {
      balanceField = getBalanceField(leaveType);

      if (!balanceField) {
        return sendError(
          res,
          400,
          "Invalid leave balance field."
        );
      }
    }

    let createdRequest;

    await session.withTransaction(async () => {
      // =========================================
      // CHECK DAILY LEAVE CAPACITY
      // =========================================

      const requestedDateValues = normalizedLeaveDates.map(
        (item) => item.date
      );

      const overlappingRequests = await LeaveRequest.find({
        employeeId,
        companyId,
        status: {
          $in: ["Pending", "Approved"],
        },
        "leaveDates.date": {
          $in: requestedDateValues,
        },
      })
        .select("leaveDates")
        .session(session);

      // Calculate already booked days for each date.
      const bookedDaysMap = new Map();

      overlappingRequests.forEach((existingRequest) => {
        (existingRequest.leaveDates || []).forEach((entry) => {
          const date = normalizeDate(entry.date);

          if (!date) return;

          const dateKey = date.toISOString().split("T")[0];

          const bookedDays =
            entry.dayType === "Half Day" ? 0.5 : 1;

          bookedDaysMap.set(
            dateKey,
            Number(
              (
                (bookedDaysMap.get(dateKey) || 0) +
                bookedDays
              ).toFixed(2)
            )
          );
        });
      });

      // Check existing + newly requested days.
      for (const item of normalizedLeaveDates) {
        const dateKey = item.date.toISOString().split("T")[0];

        const alreadyBooked = bookedDaysMap.get(dateKey) || 0;

        const requestedDays =
          item.dayType === "Half Day" ? 0.5 : 1;

        if (alreadyBooked + requestedDays > 1) {
          throw new Error(
            `You already have ${alreadyBooked} day(s) of leave booked on ${dateKey}. Only ${Math.max(
              0,
              1 - alreadyBooked
            )} day(s) remaining.`
          );
        }
      }

      // =========================================
      // CALCULATE PAID AND UNPAID DAYS
      // =========================================

      let leaveDays = 0;
      let unpaidDays = totalDays;

      if (leaveType) {
        const leaveBalance = await LeaveBalance.findOne({
          employeeId,
          companyId,
        }).session(session);

        const availableBalance = leaveBalance
          ? Math.max(
              0,
              Number(leaveBalance[balanceField] || 0)
            )
          : 0;

        leaveDays = Math.min(
          totalDays,
          availableBalance
        );

        unpaidDays = Math.max(
          0,
          Number((totalDays - leaveDays).toFixed(2))
        );

        // =========================================
        // DEDUCT AVAILABLE LEAVE BALANCE
        // =========================================

        if (leaveDays > 0) {
          const balanceUpdate = await LeaveBalance.updateOne(
            {
              employeeId,
              companyId,
              [balanceField]: {
                $gte: leaveDays,
              },
            },
            {
              $inc: {
                [balanceField]: -leaveDays,
              },
            },
            { session }
          );

          if (balanceUpdate.modifiedCount === 0) {
            throw new Error(
              "Leave balance changed. Please refresh and try again."
            );
          }
        }
      }

      // =========================================
      // CREATE LEAVE REQUEST
      // =========================================

      const [request] = await LeaveRequest.create(
        [
          {
            companyId,
            employeeId,

            leaveType: leaveType || undefined,
            isUnpaidLeave,

            leaveDates: normalizedLeaveDates,

            totalDays,
            leaveDays,
            unpaidDays,

            reason: reason.trim(),

            documents: normalizedDocuments,

            status: "Pending",

            balanceDeducted: leaveDays > 0,

            payrollProcessed: false,
            payrollProcessedAt: null,

            approvedBy: [],
            approvedBySuperAdmin: null,
            approvedAt: null,

            actionHistory: [
              {
                action: "Submitted",
                performedBy: employeeId,
                performedAt: new Date(),
                remarks: "Leave request submitted.",
              },
            ],
          },
        ],
        { session }
      );

      createdRequest = request;
    });

    return res.status(201).json({
      success: true,
      message: "Leave request submitted successfully.",
      request: createdRequest,
    });
  } catch (error) {
    console.error("Create Leave Request Error:", error);

    return sendError(res, 400, error.message);
  } finally {
    await session.endSession();
  }
};


// =====================================================
// GET MY LEAVE REQUESTS
// =====================================================

export const getMyLeaveRequests = async (req, res) => {
  try {
    const employeeId = getCurrentUserId(req);
    const companyId = getCompanyId(req);

    if (!employeeId || !companyId) {
      return sendError(
        res,
        401,
        "Employee authentication information missing."
      );
    }

    const requests = await LeaveRequest.find({
      employeeId,
      companyId,
    })
      .sort({ createdAt: -1 })
      .populate("approvedBy", "name empId")
      .populate("approvedBySuperAdmin", "name email")
      .populate("rejectedBy", "name empId")
      .populate("rejectedBySuperAdmin", "name email");

    const formattedRequests = requests.map((request) => {
      const requestData = request.toObject();

      if (
        !requestData.leaveType &&
        requestData.isUnpaidLeave === true
      ) {
        requestData.leaveType = "Unpaid Leave";
      }

      return requestData;
    });

    return res.status(200).json({
      success: true,
      requests: formattedRequests,
    });
  } catch (error) {
    console.error("Get My Leave Requests Error:", error);

    return sendError(res, 500, error.message);
  }
};

// =====================================================
// GET PENDING LEAVE REQUESTS FOR CURRENT APPROVER
// =====================================================
export const getPendingLeaveRequests = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const currentUserId = getCurrentUserId(req);

    if (!companyId || !currentUserId) {
      return sendError(
        res,
        401,
        "Authentication information missing."
      );
    }

    const currentEmployee = await Employee.findOne({
      _id: currentUserId,
      companyId,
    }).populate("roleId");

    if (!currentEmployee) {
      return sendError(res, 404, "Employee not found.");
    }

    const requests = await LeaveRequest.find({
      companyId,
      status: "Pending",
    })
      .populate({
        path: "employeeId",
        select: "name empId companyId roleId departmentId",
        populate: [
          {
            path: "roleId",
            select: "roleName parentRoleId",
          },
          {
            path: "departmentId",
            select: "departmentName",
          },
        ],
      })
      .populate("approvedBy", "name empId")
      .sort({ createdAt: -1 });

    const currentRoleId = getId(currentEmployee.roleId);
    const currentIsHR = isHR(currentEmployee.roleId);

    const filteredRequests = requests.filter((request) => {
      const applicant = request.employeeId;
      const applicantRole = applicant?.roleId;

      if (!applicant || !applicantRole) {
        return false;
      }

      // HR can see all pending requests
      if (currentIsHR) {
        return true;
      }

      const parentRoleId = getId(
        applicantRole.parentRoleId
      );

      // Other approvers can see direct child role requests
      return (
        Boolean(parentRoleId) &&
        currentRoleId === parentRoleId
      );
    });

    // =========================================
    // FORMAT UNPAID LEAVE TYPE
    // =========================================

    const formattedRequests = filteredRequests.map((request) => {
      const requestData = request.toObject();

      if (
        !requestData.leaveType &&
        requestData.isUnpaidLeave === true
      ) {
        requestData.leaveType = "Unpaid Leave";
      }

      return requestData;
    });

    return res.status(200).json({
      success: true,
      requests: formattedRequests,
    });
  } catch (error) {
    console.error("Get Pending Leave Requests Error:", error);

    return sendError(res, 500, error.message);
  }
};

// =====================================================
// SUPER ADMIN — GET TOP-LEVEL EMPLOYEE PENDING REQUESTS
// =====================================================


export const getSuperAdminPendingLeaveRequests = async (
  req,
  res
) => {
  try {
    if (!isSuperAdmin(req)) {
      return sendError(
        res,
        403,
        "Super Admin access required."
      );
    }

    const companyId = getCompanyId(req);

    if (!companyId) {
      return sendError(
        res,
        400,
        "Company information missing."
      );
    }

    const requests = await LeaveRequest.find({
      companyId,
      status: "Pending",
    })
      .populate({
        path: "employeeId",
        select: "name empId companyId roleId departmentId",
        populate: [
          {
            path: "roleId",
            select: "roleName parentRoleId",
          },
          {
            path: "departmentId",
            select: "departmentName",
          },
        ],
      })
      .populate("approvedBy", "name empId")
      .sort({ createdAt: -1 });

    // Only top-level employees (without parent role)
    const filteredRequests = requests.filter((request) => {
      const applicant = request.employeeId;
      const applicantRole = applicant?.roleId;

      return (
        Boolean(applicant) &&
        Boolean(applicantRole) &&
        !applicantRole.parentRoleId
      );
    });

    // =========================================
    // FORMAT UNPAID LEAVE TYPE
    // =========================================

    const formattedRequests = filteredRequests.map((request) => {
      const requestData = request.toObject();

      if (
        !requestData.leaveType &&
        requestData.isUnpaidLeave === true
      ) {
        requestData.leaveType = "Unpaid Leave";
      }

      return requestData;
    });

    return res.status(200).json({
      success: true,
      requests: formattedRequests,
    });
  } catch (error) {
    console.error(
      "Get Super Admin Pending Leave Requests Error:",
      error
    );

    return sendError(res, 500, error.message);
  }
};


// =====================================================
// APPROVE LEAVE REQUEST
// Handles regular leave + Comp-Off leave.
// =====================================================

export const approveLeaveRequest = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { leaveRequestId } = req.params;
    const currentUserId = getCurrentUserId(req);
    const companyId = getCompanyId(req);

    if (
      !mongoose.Types.ObjectId.isValid(leaveRequestId) ||
      !currentUserId ||
      !companyId
    ) {
      return sendError(
        res,
        400,
        "Invalid request information."
      );
    }

    let result;

    await session.withTransaction(async () => {
      const request = await LeaveRequest.findOne({
        _id: leaveRequestId,
        companyId,
        status: "Pending",
      }).session(session);

      if (!request) {
        throw new Error(
          "Pending leave request not found or already processed."
        );
      }

      const applicant = await Employee.findOne({
        _id: request.employeeId,
        companyId,
      }).session(session);

      if (!applicant) {
        throw new Error("Applicant employee not found.");
      }

      // =========================================
      // CHECK APPROVAL PERMISSION
      // =========================================

      let allowed = false;

      if (isSuperAdmin(req)) {
        allowed = await canSuperAdminApprove(applicant);
      } else {
        const approval = await getApproverInfo(
          req,
          applicant
        );

        allowed = approval.allowed;
      }

      if (!allowed) {
        throw new Error(
          "You are not authorized to approve this request."
        );
      }

      // =========================================
      // ADD UNPAID DAYS TO EXTRA LEAVE
      // AND MONTH-WISE UNPAID LEAVE RECORD
      // =========================================

      const unpaidDays = Number(request.unpaidDays || 0);

      if (unpaidDays > 0) {
        const leaveDates = [...(request.leaveDates || [])].sort(
          (a, b) => new Date(a.date) - new Date(b.date)
        );

        let remainingUnpaid = unpaidDays;

        const monthlyUnpaidMap = new Map();

        // Allocate unpaid days from the LAST leave date
        for (let i = leaveDates.length - 1; i >= 0; i--) {
          if (remainingUnpaid <= 0) break;

          const leaveDate = leaveDates[i];

          const capacity =
            leaveDate.dayType === "Half Day"
              ? 0.5
              : leaveDate.dayType === "Full Day"
              ? 1
              : 0;

          if (!capacity || !leaveDate.date) {
            throw new Error(
              `Invalid leave date/dayType in request ${request._id}`
            );
          }

          const unpaidForDate = Math.min(
            capacity,
            remainingUnpaid
          );

          // Get YYYY-MM using Kolkata timezone
          const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
          }).formatToParts(new Date(leaveDate.date));

          const year = parts.find(
            (p) => p.type === "year"
          ).value;

          const month = parts.find(
            (p) => p.type === "month"
          ).value;

          const monthKey = `${year}-${month}`;

          monthlyUnpaidMap.set(
            monthKey,
            Number(
              (
                (monthlyUnpaidMap.get(monthKey) || 0) +
                unpaidForDate
              ).toFixed(2)
            )
          );

          remainingUnpaid = Number(
            (remainingUnpaid - unpaidForDate).toFixed(2)
          );
        }

        if (remainingUnpaid > 0) {
          throw new Error(
            `Could not allocate ${remainingUnpaid} unpaid days for request ${request._id}`
          );
        }

        // Create or update LeaveBalance
        let leaveBalance = await LeaveBalance.findOne({
          employeeId: request.employeeId,
          companyId,
        }).session(session);

        if (!leaveBalance) {
          leaveBalance = new LeaveBalance({
            employeeId: request.employeeId,
            companyId,
            extraLeaveTaken: 0,
            unpaidLeavesByMonth: [],
          });
        }

        // Update total extra leave
        leaveBalance.extraLeaveTaken = Number(
          (
            Number(leaveBalance.extraLeaveTaken || 0) +
            unpaidDays
          ).toFixed(2)
        );

        // Update month-wise records
        for (const [month, days] of monthlyUnpaidMap) {
          const existingMonth =
            leaveBalance.unpaidLeavesByMonth.find(
              (item) => item.month === month
            );

          if (existingMonth) {
            existingMonth.days = Number(
              (Number(existingMonth.days || 0) + days).toFixed(2)
            );
          } else {
            leaveBalance.unpaidLeavesByMonth.push({
              month,
              days,
            });
          }
        }

        await leaveBalance.save({ session });
      }

      // =========================================
      // UPDATE APPROVAL INFORMATION
      // =========================================

      const superAdminApproval = isSuperAdmin(req);

      request.status = "Approved";

      if (superAdminApproval) {
        request.approvedBySuperAdmin = currentUserId;
      } else {
        // Prevent duplicate employee approvals
        const alreadyApproved = request.approvedBy.some(
          (id) => id.toString() === currentUserId.toString()
        );

        if (!alreadyApproved) {
          request.approvedBy.push(currentUserId);
        }
      }

      request.approvedAt = new Date();

      // =========================================
      // ACTION HISTORY
      // =========================================

      request.actionHistory.push({
        action: "Approved",

        performedBy: superAdminApproval
          ? null
          : currentUserId,

        performedBySuperAdmin: superAdminApproval
          ? currentUserId
          : null,

        performedAt: new Date(),
        remarks: req.body?.remarks?.trim() || "",
      });

      await request.save({ session });

      result = request;
    });

    return res.status(200).json({
      success: true,
      message: "Leave request approved successfully.",
      request: result,
    });
  } catch (error) {
    console.error("Approve Leave Request Error:", error);

    return sendError(
      res,
      error.message.includes("not authorized") ? 403 : 400,
      error.message
    );
  } finally {
    await session.endSession();
  }
};

// =====================================================
// REJECT LEAVE REQUEST
// Refunds regular paid balance + reserved Comp-Off balance.
// =====================================================
export const rejectLeaveRequest = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { leaveRequestId } = req.params;
    const currentUserId = getCurrentUserId(req);
    const companyId = getCompanyId(req);
    const rejectionReason = req.body?.rejectionReason;

    if (
      !mongoose.Types.ObjectId.isValid(leaveRequestId) ||
      !currentUserId ||
      !companyId
    ) {
      return sendError(res, 400, "Invalid leave request information.");
    }

    if (
      typeof rejectionReason !== "string" ||
      !rejectionReason.trim()
    ) {
      return sendError(res, 400, "Rejection reason is required.");
    }

    let result;

    await session.withTransaction(async () => {
      const request = await LeaveRequest.findOne({
        _id: leaveRequestId,
        companyId,
        status: "Pending",
      }).session(session);

      if (!request) {
        throw new Error("Pending leave request not found.");
      }

      const applicant = await Employee.findOne({
        _id: request.employeeId,
        companyId,
      }).session(session);

      if (!applicant) {
        throw new Error("Applicant employee not found.");
      }

      // =========================================
      // CHECK REJECTION PERMISSION
      // =========================================

      let allowed = false;

      if (isSuperAdmin(req)) {
        allowed = await canSuperAdminApprove(applicant);
      } else {
        const approval = await getApproverInfo(req, applicant);
        allowed = approval.allowed;
      }

      if (!allowed) {
        throw new Error(
          "You are not authorized to reject this request."
        );
      }

      // =========================================
      // REFUND LEAVE BALANCE
      // =========================================

      if (request.balanceDeducted) {
        if (!request.leaveType) {
          if (request.isUnpaidLeave === true) {
            request.balanceDeducted = false;
          } else {
            throw new Error(
              "Leave type is missing for the deducted balance."
            );
          }
        } else {
          const balanceField = getBalanceField(request.leaveType);

          if (!balanceField) {
            throw new Error(
              `Invalid balance field for ${request.leaveType}.`
            );
          }

          const refundDays = Number(request.leaveDays || 0);

          if (refundDays > 0) {
            const refund = await LeaveBalance.updateOne(
              {
                employeeId: request.employeeId,
                companyId,
              },
              {
                $inc: {
                  [balanceField]: refundDays,
                },
              },
              { session }
            );

            if (refund.matchedCount === 0) {
              throw new Error(
                "Employee leave balance not found during refund."
              );
            }
          }

          request.balanceDeducted = false;
        }
      }

      // =========================================
      // ADD REJECTION HISTORY
      // =========================================

      const superAdminRejection = isSuperAdmin(req);
      const rejectedAt = new Date();
      const trimmedReason = rejectionReason.trim();

      request.status = "Rejected";

      request.rejectedBy = superAdminRejection
        ? null
        : currentUserId;

      request.rejectedBySuperAdmin = superAdminRejection
        ? currentUserId
        : null;

      request.rejectedAt = rejectedAt;

      request.rejectionHistory.push({
        reason: trimmedReason,

        rejectedBy: superAdminRejection
          ? null
          : currentUserId,

        rejectedBySuperAdmin: superAdminRejection
          ? currentUserId
          : null,

        rejectedAt,
      });

      // =========================================
      // ACTION HISTORY
      // =========================================

      request.actionHistory.push({
        action: "Rejected",

        performedBy: superAdminRejection
          ? null
          : currentUserId,

        performedBySuperAdmin: superAdminRejection
          ? currentUserId
          : null,

        performedAt: rejectedAt,
        remarks: trimmedReason,
      });

      await request.save({ session });

      result = request;
    });

    await result.populate([
      {
        path: "rejectionHistory.rejectedBy",
        select: "name empId",
      },
      {
        path: "rejectionHistory.rejectedBySuperAdmin",
        select: "name email",
      },
    ]);

    return res.status(200).json({
      success: true,
      message:
        "Leave request rejected and applicable leave balance refunded.",
      request: result,
    });
  } catch (error) {
    console.error("Reject Leave Request Error:", error);

    return sendError(
      res,
      error.message.includes("not authorized") ? 403 : 400,
      error.message
    );
  } finally {
    await session.endSession();
  }
};

export const resubmitLeaveRequest = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { leaveRequestId } = req.params;

    const employeeId = getCurrentUserId(req);
    const companyId = getCompanyId(req);

    const {
      leaveType,
      isUnpaidLeave = false,
      leaveDates,
      reason,
      documents = [],
    } = req.body;

    if (
      !mongoose.Types.ObjectId.isValid(leaveRequestId) ||
      !employeeId ||
      !companyId
    ) {
      return sendError(res, 400, "Invalid request information.");
    }

    // =========================================
    // BASIC VALIDATION
    // =========================================

    const allowedLeaveTypes = [
      "Casual Leave",
      "Sick Leave",
      "Paid Leave",
      "Comp-Off",
    ];

    if (
      leaveType &&
      !allowedLeaveTypes.includes(leaveType)
    ) {
      return sendError(res, 400, "Invalid leave type.");
    }

    if (typeof isUnpaidLeave !== "boolean") {
      return sendError(
        res,
        400,
        "Invalid unpaid leave selection."
      );
    }

    if (!leaveType && isUnpaidLeave !== true) {
      return sendError(
        res,
        400,
        "Please select a leave type or apply for unpaid leave."
      );
    }

    if (!reason?.trim()) {
      return sendError(res, 400, "Leave reason is required.");
    }

    if (!Array.isArray(leaveDates) || leaveDates.length === 0) {
      return sendError(
        res,
        400,
        "Please select at least one leave date."
      );
    }

    // =========================================
    // DOCUMENT VALIDATION
    // =========================================

    if (!Array.isArray(documents)) {
      return sendError(res, 400, "Documents must be an array.");
    }

    const normalizedDocuments = [];

    for (const document of documents) {
      if (
        !document ||
        typeof document !== "object" ||
        typeof document.fileUrl !== "string" ||
        !document.fileUrl.trim()
      ) {
        return sendError(
          res,
          400,
          "Invalid document information."
        );
      }

      normalizedDocuments.push({
        fileName: String(document.fileName || "").trim(),
        fileUrl: document.fileUrl.trim(),
        fileType: String(document.fileType || "").trim(),
        uploadedAt: document.uploadedAt
          ? new Date(document.uploadedAt)
          : new Date(),
      });
    }

    // =========================================
    // NORMALIZE LEAVE DATES
    // =========================================

    const normalizedLeaveDates = [];
    const selectedDates = new Set();

    for (const item of leaveDates) {
      if (!item?.date || !item?.dayType) {
        return sendError(
          res,
          400,
          "Invalid leave date selection."
        );
      }

      if (!["Full Day", "Half Day"].includes(item.dayType)) {
        return sendError(
          res,
          400,
          "Day type must be Full Day or Half Day."
        );
      }

      const date = normalizeDate(item.date);

      if (!date) {
        return sendError(res, 400, "Invalid leave date.");
      }

      const dateKey = date.toISOString().split("T")[0];

      if (selectedDates.has(dateKey)) {
        return sendError(
          res,
          400,
          "Duplicate leave dates are not allowed."
        );
      }

      selectedDates.add(dateKey);

      normalizedLeaveDates.push({
        date,
        dayType: item.dayType,
      });
    }

    normalizedLeaveDates.sort((a, b) => a.date - b.date);

    const totalDays = normalizedLeaveDates.reduce(
      (total, item) =>
        total + (item.dayType === "Full Day" ? 1 : 0.5),
      0
    );

    let balanceField = null;

    if (leaveType) {
      balanceField = getBalanceField(leaveType);

      if (!balanceField) {
        return sendError(
          res,
          400,
          "Invalid leave balance field."
        );
      }
    }

    let result;

    await session.withTransaction(async () => {
      // =========================================
      // FIND OWN REJECTED REQUEST
      // =========================================

      const request = await LeaveRequest.findOne({
        _id: leaveRequestId,
        employeeId,
        companyId,
        status: "Rejected",
      }).session(session);

      if (!request) {
        throw new Error(
          "Rejected leave request not found. You can resubmit only your own rejected request."
        );
      }

      // Rejected requests should already have refunded their balance.
      if (request.balanceDeducted) {
        throw new Error(
          "Previous leave balance reservation has not been refunded. Please contact HR."
        );
      }

      // =========================================
      // CHECK OVERLAPPING REQUESTS
      // Exclude the current request itself.
      // =========================================

      const requestedDateValues = normalizedLeaveDates.map(
        (item) => item.date
      );

const overlappingRequests = await LeaveRequest.find({
  _id: { $ne: request._id },
  employeeId,
  companyId,
  status: {
    $in: ["Pending", "Approved"],
  },
  "leaveDates.date": {
    $in: requestedDateValues,
  },
})
  .select("leaveDates")
  .session(session);

// Calculate already booked days for each date.
const bookedDaysMap = new Map();

overlappingRequests.forEach((existingRequest) => {
  (existingRequest.leaveDates || []).forEach((entry) => {
    const dateKey = normalizeDate(entry.date)
      ?.toISOString()
      .split("T")[0];

    if (!dateKey) return;

    const days = entry.dayType === "Half Day" ? 0.5 : 1;

    bookedDaysMap.set(
      dateKey,
      Number(
        ((bookedDaysMap.get(dateKey) || 0) + days).toFixed(2)
      )
    );
  });
});

// Check existing + newly requested days.
for (const item of normalizedLeaveDates) {
  const dateKey = item.date.toISOString().split("T")[0];

  const alreadyBooked = bookedDaysMap.get(dateKey) || 0;

  const requestedDays =
    item.dayType === "Half Day" ? 0.5 : 1;

  if (alreadyBooked + requestedDays > 1) {
    throw new Error(
      `You already have ${alreadyBooked} day(s) of leave booked on ${dateKey}. Only ${Math.max(
        0,
        1 - alreadyBooked
      )} day(s) remaining.`
    );
  }
}

      if (overlappingRequest) {
        throw new Error(
          "You already have a pending or approved leave request for one or more selected dates."
        );
      }

      // =========================================
      // CALCULATE PAID AND UNPAID DAYS
      // =========================================

      let leaveDays = 0;
      let unpaidDays = totalDays;

      if (leaveType) {
        const leaveBalance = await LeaveBalance.findOne({
          employeeId,
          companyId,
        }).session(session);

        const availableBalance = leaveBalance
          ? Math.max(
              0,
              Number(leaveBalance[balanceField] || 0)
            )
          : 0;

        leaveDays = Math.min(totalDays, availableBalance);

        unpaidDays = Math.max(
          0,
          Number((totalDays - leaveDays).toFixed(2))
        );

        // =========================================
        // DEDUCT BALANCE AGAIN ON RESUBMISSION
        // =========================================

        if (leaveDays > 0) {
          const balanceUpdate = await LeaveBalance.updateOne(
            {
              employeeId,
              companyId,
              [balanceField]: {
                $gte: leaveDays,
              },
            },
            {
              $inc: {
                [balanceField]: -leaveDays,
              },
            },
            { session }
          );

          if (balanceUpdate.modifiedCount === 0) {
            throw new Error(
              "Leave balance changed. Please refresh and try again."
            );
          }
        }
      }

      // =========================================
      // UPDATE THE SAME REQUEST
      // =========================================

      request.leaveType = leaveType || undefined;
      request.isUnpaidLeave = isUnpaidLeave;

      request.leaveDates = normalizedLeaveDates;

      request.totalDays = totalDays;
      request.leaveDays = leaveDays;
      request.unpaidDays = unpaidDays;

      request.reason = reason.trim();
      request.documents = normalizedDocuments;

      request.status = "Pending";
      request.balanceDeducted = leaveDays > 0;

      // Reset current approval/rejection information.
      // Previous rejection details remain in rejectionHistory.

      request.approvedBy = [];
      request.approvedBySuperAdmin = null;
      request.approvedAt = null;

      request.rejectedBy = null;
      request.rejectedBySuperAdmin = null;
      request.rejectedAt = null;

      // =========================================
      // ACTION HISTORY
      // =========================================

      request.actionHistory.push({
        action: "Resubmitted",
        performedBy: employeeId,
        performedAt: new Date(),
        remarks: "Leave request updated and resubmitted by employee.",
      });

      await request.save({ session });

      result = request;
    });

    await result.populate([
      {
        path: "rejectionHistory.rejectedBy",
        select: "name empId",
      },
      {
        path: "rejectionHistory.rejectedBySuperAdmin",
        select: "name email",
      },
    ]);

    return res.status(200).json({
      success: true,
      message: "Leave request resubmitted successfully.",
      request: result,
    });
  } catch (error) {
    console.error("Resubmit Leave Request Error:", error);

    return sendError(res, 400, error.message);
  } finally {
    await session.endSession();
  }
};

// =====================================================
// EMPLOYEE — WITHDRAW OWN PENDING LEAVE REQUEST
// Refunds regular paid balance + reserved Comp-Off balance.
// =====================================================

export const withdrawLeaveRequest = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { leaveRequestId } = req.params;
    const { reason } = req.body;

    const employeeId = getCurrentUserId(req);
    const companyId = getCompanyId(req);

    if (
      !mongoose.Types.ObjectId.isValid(leaveRequestId) ||
      !employeeId ||
      !companyId
    ) {
      return sendError(
        res,
        400,
        "Invalid leave request information."
      );
    }

    let result;
    let responseMessage = "";

    await session.withTransaction(async () => {
      const request = await LeaveRequest.findOne({
        _id: leaveRequestId,
        employeeId,
        companyId,
      }).session(session);

      if (!request) {
        throw new Error("Leave request not found.");
      }

      // =========================================
      // APPROVED LEAVE: SUBMIT WITHDRAWAL REQUEST
      // =========================================

      if (request.status === "Approved") {
        if (!reason || !reason.trim()) {
          throw new Error(
            "Withdrawal reason is required for approved leave."
          );
        }

        // Prevent duplicate pending withdrawal requests.
        if (request.withdrawalStatus === "Pending") {
          throw new Error(
            "Your withdrawal request is already pending."
          );
        }

        // Store every withdrawal reason.
        request.withdrawalReasons.push(reason.trim());

        // Set latest withdrawal request status.
        request.withdrawalStatus = "Pending";

        await request.save({ session });

        result = request;

        responseMessage =
          "Withdrawal request submitted successfully. Waiting for approval.";

        return;
      }

      // =========================================
      // PENDING LEAVE: DIRECT WITHDRAWAL
      // =========================================

      if (request.status !== "Pending") {
        throw new Error(
          "You can withdraw only pending or approved leave requests."
        );
      }

      // =========================================
      // REFUND LEAVE BALANCE
      // =========================================

      if (request.balanceDeducted) {
        if (!request.leaveType) {
          if (request.isUnpaidLeave === true) {
            // Unpaid Leave has no leave balance to refund.
            request.balanceDeducted = false;
          } else {
            throw new Error(
              "Leave type is missing for the deducted balance."
            );
          }
        } else {
          const balanceField = getBalanceField(
            request.leaveType
          );

          if (!balanceField) {
            throw new Error(
              `Invalid balance field for ${request.leaveType}.`
            );
          }

          const refundDays = Number(request.leaveDays || 0);

          if (refundDays > 0) {
            const refund = await LeaveBalance.updateOne(
              {
                employeeId,
                companyId,
              },
              {
                $inc: {
                  [balanceField]: refundDays,
                },
              },
              { session }
            );

            if (refund.matchedCount === 0) {
              throw new Error(
                "Employee leave balance not found during refund."
              );
            }
          }

          request.balanceDeducted = false;
        }
      }

      // =========================================
      // UPDATE LEAVE STATUS
      // =========================================

      request.status = "Withdrawn";

      request.actionHistory.push({
        action: "Withdrawn",
        performedBy: employeeId,
        performedAt: new Date(),
        remarks: "Leave request withdrawn by employee.",
      });

      await request.save({ session });

      result = request;

      responseMessage =
        "Leave request withdrawn successfully. Applicable leave balance refunded.";
    });

    return res.status(200).json({
      success: true,
      message: responseMessage,
      request: result,
    });
  } catch (error) {
    console.error("Withdraw Leave Request Error:", error);

    return sendError(res, 400, error.message);
  } finally {
    await session.endSession();
  }
};
export const acceptWithdrawalRequest = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { leaveRequestId } = req.params;

    const employeeId = getCurrentUserId(req);
    const companyId = getCompanyId(req);

    if (
      !mongoose.Types.ObjectId.isValid(leaveRequestId) ||
      !employeeId ||
      !companyId
    ) {
      return sendError(
        res,
        400,
        "Invalid leave request information."
      );
    }

    let result;

    await session.withTransaction(async () => {
      const request = await LeaveRequest.findOne({
        _id: leaveRequestId,
        companyId,
        status: "Approved",
        withdrawalStatus: "Pending",
      }).session(session);

      if (!request) {
        throw new Error(
          "Pending withdrawal request not found."
        );
      }

      // =========================================
      // RESTORE LEAVE BALANCE
      // =========================================

      if (request.balanceDeducted) {
        if (!request.leaveType) {
          if (request.isUnpaidLeave === true) {
            request.balanceDeducted = false;
          } else {
            throw new Error(
              "Leave type is missing for the deducted balance."
            );
          }
        } else {
          const balanceField = getBalanceField(
            request.leaveType
          );

          if (!balanceField) {
            throw new Error(
              `Invalid balance field for ${request.leaveType}.`
            );
          }

          const refundDays = Number(request.leaveDays || 0);

          if (refundDays > 0) {
            const refund = await LeaveBalance.updateOne(
              {
                employeeId: request.employeeId,
                companyId,
              },
              {
                $inc: {
                  [balanceField]: refundDays,
                },
              },
              { session }
            );

            if (refund.matchedCount === 0) {
              throw new Error(
                "Employee leave balance not found during refund."
              );
            }
          }

          request.balanceDeducted = false;
        }
      }

      // =========================================
      // ACCEPT WITHDRAWAL REQUEST
      // =========================================

      request.withdrawalStatus = "Accepted";
      request.status = "Withdrawn";

      request.actionHistory.push({
        action: "Withdrawn",
        performedBy: employeeId,
        performedAt: new Date(),
        remarks:
          "Withdrawal request accepted. Applicable leave balance restored.",
      });

      await request.save({ session });

      result = request;
    });

    return res.status(200).json({
      success: true,
      message:
        "Withdrawal request accepted successfully. Leave request withdrawn and applicable leave balance restored.",
      request: result,
    });
  } catch (error) {
    console.error("Accept Withdrawal Request Error:", error);

    return sendError(res, 400, error.message);
  } finally {
    await session.endSession();
  }
};
export const rejectWithdrawalRequest = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { leaveRequestId } = req.params;

    const employeeId = getCurrentUserId(req);
    const companyId = getCompanyId(req);

    if (
      !mongoose.Types.ObjectId.isValid(leaveRequestId) ||
      !employeeId ||
      !companyId
    ) {
      return sendError(
        res,
        400,
        "Invalid leave request information."
      );
    }

    let result;

    await session.withTransaction(async () => {
      const request = await LeaveRequest.findOne({
        _id: leaveRequestId,
        companyId,
        status: "Approved",
        withdrawalStatus: "Pending",
      }).session(session);

      if (!request) {
        throw new Error(
          "Pending withdrawal request not found."
        );
      }

      // =========================================
      // REJECT WITHDRAWAL REQUEST
      // =========================================

      request.withdrawalStatus = "Rejected";

      // Original leave status remains Approved.
      request.status = "Approved";

      request.actionHistory.push({
        action: "Rejected",
        performedBy: employeeId,
        performedAt: new Date(),
        remarks: "Withdrawal request rejected.",
      });

      await request.save({ session });

      result = request;
    });

    return res.status(200).json({
      success: true,
      message: "Withdrawal request rejected successfully.",
      request: result,
    });
  } catch (error) {
    console.error("Reject Withdrawal Request Error:", error);

    return sendError(res, 400, error.message);
  } finally {
    await session.endSession();
  }
};

// =====================================================
// HR — APPROVE COMP-OFF EARNING REQUEST
// =====================================================

export const approveCompOffRequest = async (req, res) => {
  try {
    const userId = getCurrentUserId(req);
    const companyId = getCompanyId(req);
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return sendError(
        res,
        400,
        "Invalid Comp-Off request ID"
      );
    }

    if (!userId || !companyId) {
      return sendError(
        res,
        400,
        "Invalid employee or company information"
      );
    }

    const currentEmployee = await Employee.findOne({
      _id: userId,
      companyId,
    }).populate("roleId", "roleName");

    if (!currentEmployee) {
      return sendError(res, 404, "Employee not found");
    }

    if (!isHR(currentEmployee.roleId)) {
      return sendError(
        res,
        403,
        "Only HR can approve Comp-Off requests"
      );
    }

    const compOff = await CompOff.findOneAndUpdate(
      {
        _id: id,
        companyId,
        recordType: "Request",
        createdBy: userId,
        employeeId: { $ne: userId },
        status: "Pending",
      },
      {
        $set: {
          status: "Approved",
          creditedDays: 1,
          remainingDays: 1,
          usedDays: 0,
          verifiedBy: userId,
          verifiedAt: new Date(),
          rejectionReason: "",
        },
      },
      {
        new: true,
        runValidators: true,
      }
    ).populate("employeeId", "name empId");

    if (!compOff) {
      return sendError(
        res,
        404,
        "Pending Comp-Off request not found or you are not authorized to approve it"
      );
    }

    return res.status(200).json({
      success: true,
      message: "Comp-Off request approved successfully",
      compOff,
    });
  } catch (error) {
    console.error("Approve Comp-Off Request Error:", error);

    return sendError(
      res,
      500,
      error.message || "Failed to approve Comp-Off request"
    );
  }
};

// =====================================================
// HR — REJECT COMP-OFF EARNING REQUEST
// =====================================================

export const rejectCompOffRequest = async (req, res) => {
  try {
    const userId = getCurrentUserId(req);
    const companyId = getCompanyId(req);
    const { id } = req.params;
    const { rejectionReason } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return sendError(
        res,
        400,
        "Invalid Comp-Off request ID"
      );
    }

    if (!userId || !companyId) {
      return sendError(
        res,
        400,
        "Invalid employee or company information"
      );
    }

    if (!rejectionReason || !rejectionReason.trim()) {
      return sendError(
        res,
        400,
        "Rejection reason is required"
      );
    }

    const currentEmployee = await Employee.findOne({
      _id: userId,
      companyId,
    }).populate("roleId", "roleName");

    if (!currentEmployee) {
      return sendError(res, 404, "Employee not found");
    }

    if (!isHR(currentEmployee.roleId)) {
      return sendError(
        res,
        403,
        "Only HR can reject Comp-Off requests"
      );
    }

    const compOff = await CompOff.findOneAndUpdate(
      {
        _id: id,
        companyId,
        recordType: "Request",
        createdBy: userId,
        employeeId: { $ne: userId },
        status: "Pending",
      },
      {
        $set: {
          status: "Rejected",
          verifiedBy: userId,
          verifiedAt: new Date(),
          rejectionReason: rejectionReason.trim(),
        },
      },
      {
        new: true,
        runValidators: true,
      }
    ).populate("employeeId", "name empId");

    if (!compOff) {
      return sendError(
        res,
        404,
        "Pending Comp-Off request not found or you are not authorized to reject it"
      );
    }

    return res.status(200).json({
      success: true,
      message: "Comp-Off request rejected successfully",
      compOff,
    });
  } catch (error) {
    console.error("Reject Comp-Off Request Error:", error);

    return sendError(
      res,
      500,
      error.message || "Failed to reject Comp-Off request"
    );
  }
};

// =====================================================
// SUPER ADMIN — PENDING HR PERSONAL COMP-OFF REQUESTS
// =====================================================

export const getSuperAdminPendingCompOffRequests = async (
  req,
  res
) => {
  try {
    if (!isSuperAdmin(req)) {
      return sendError(
        res,
        403,
        "Super Admin access required"
      );
    }

    const companyId = getCompanyId(req);

    if (!companyId) {
      return sendError(res, 400, "Company ID is required");
    }

    const requests = await CompOff.find({
      companyId,
      recordType: "Request",
      status: "Pending",
      $expr: {
        $eq: ["$employeeId", "$createdBy"],
      },
    })
      .populate({
        path: "employeeId",
        select: "name empId email roleId departmentId",
        populate: {
          path: "roleId",
          select: "roleName parentRoleId",
        },
      })
      .populate({
        path: "createdBy",
        select: "name empId email roleId",
        populate: {
          path: "roleId",
          select: "roleName parentRoleId",
        },
      })
      .sort({ createdAt: -1 });

    const hrRequests = requests.filter((request) => {
      const employee = request.employeeId;
      const role = employee?.roleId;

      return employee && isHR(role);
    });

    return res.status(200).json({
      success: true,
      count: hrRequests.length,
      requests: hrRequests,
    });
  } catch (error) {
    console.error(
      "Get Super Admin Pending Comp-Off Error:",
      error
    );

    return sendError(
      res,
      500,
      "Failed to fetch pending Comp-Off requests"
    );
  }
};

export const getAllCompanyEmployeeLeavesForSuperAdmin = async (
  req,
  res
) => {
  try {
    if (!["superadmin", "admin"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Admin or Super Admin access required",
      });
    }

    const companyId = req.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    const requests = await LeaveRequest.find({
      companyId,
    })
      .populate({
        path: "employeeId",
        select: "name empId email roleId departmentId",
        populate: [
          {
            path: "roleId",
            select: "roleName parentRoleId",
          },
          {
            path: "departmentId",
            select: "departmentName",
          },
        ],
      })
      .populate("approvedBy", "name empId")
      .populate("approvedBySuperAdmin", "name email")
      .populate("rejectedBy", "name empId")
      .populate("rejectedBySuperAdmin", "name email")
      .sort({ createdAt: -1 });

    const formattedRequests = requests.map((request) => {
      const requestData = request.toObject();

      if (
        !requestData.leaveType &&
        requestData.isUnpaidLeave === true
      ) {
        requestData.leaveType = "Unpaid Leave";
      }

      return requestData;
    });

    return res.status(200).json({
      success: true,
      count: formattedRequests.length,
      requests: formattedRequests,
    });
  } catch (error) {
    console.error(
      "Get All Company Employee Leaves For Admin/Super Admin Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to fetch company employee leave records",
      error: error.message,
    });
  }
};
export const getAllEmployeeLeaves = async (req, res) => {
  try {
    const employee = await Employee.findOne({
      _id: req.user.id,
      status: "active",
    }).select("companyId roleId");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const role = await Role.findById(employee.roleId)
      .select("roleName");

    const roleName = role?.roleName?.trim()?.toLowerCase();

    const hasHRAccess = ["hr", "head recruiter"].includes(roleName);

    if (!hasHRAccess) {
      return res.status(403).json({
        success: false,
        message: "HR access required",
      });
    }

    const companyId = employee.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    const requests = await LeaveRequest.find({
      companyId,
      status: { $ne: "Withdrawn" },
    })
      .populate({
        path: "employeeId",
        select: "name empId email roleId departmentId",
        populate: [
          {
            path: "roleId",
            select: "roleName parentRoleId",
          },
          {
            path: "departmentId",
            select: "departmentName",
          },
        ],
      })
      .populate("approvedBy", "name empId")
      .populate("approvedBySuperAdmin", "name email")
      .populate("rejectedBy", "name empId")
      .populate("rejectedBySuperAdmin", "name email")
      .sort({ createdAt: -1 });

    const formattedRequests = requests.map((request) => {
      const requestData = request.toObject();

      if (
        !requestData.leaveType &&
        requestData.isUnpaidLeave === true
      ) {
        requestData.leaveType = "Unpaid Leave";
      }

      return requestData;
    });

    return res.status(200).json({
      success: true,
      count: formattedRequests.length,
      requests: formattedRequests,
    });
  } catch (error) {
    console.error("Get All Employee Leaves Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch employee leave records",
      error: error.message,
    });
  }
};
export const getAllEmployeeLeaveBalances = async (req, res) => {
  try {
    const companyId = req.user?.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required.",
      });
    }

    // Get all employees of the company
    const employees = await Employee.find({
      companyId,
    })
      .select("name empId email roleId departmentId")
      .populate("roleId", "roleName")
      .populate("departmentId", "departmentName")
      .sort({ name: 1 });

    const employeeIds = employees.map(
      (employee) => employee._id
    );

    // Get all employee leave balances
    const balances = await LeaveBalance.find({
      companyId,
      employeeId: { $in: employeeIds },
    })
      .select(
        "companyId employeeId casualLeave sickLeave paidLeave compOff extraLeaveTaken unpaidLeavesByMonth accrualHistory lastAccrualMonth"
      )
      .lean();

    const balanceMap = new Map(
      balances.map((balance) => [
        balance.employeeId.toString(),
        balance,
      ])
    );

    const result = employees.map((employee) => ({
      employee,
      leaveBalance:
        balanceMap.get(employee._id.toString()) || null,
    }));

    return res.status(200).json({
      success: true,
      count: result.length,
      employees: result,
    });
  } catch (error) {
    console.error("Get All Employee Leave Balances Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch employee leave balances.",
      error: error.message,
    });
  }
};

export const getAllEmployeeLeaveBalancesForSuperAdmin = async (req, res) => {
  try {
    const companyId = req.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required.",
      });
    }

    const employees = await Employee.find({
      companyId,
    })
      .select("name empId email roleId departmentId")
      .populate("roleId", "roleName")
      .populate("departmentId", "departmentName")
      .sort({ name: 1 })
      .lean();

    const employeeIds = employees.map(
      (employee) => employee._id
    );

    const balances = await LeaveBalance.find({
      companyId,
      employeeId: { $in: employeeIds },
    }).lean();

    const balanceMap = new Map(
      balances.map((balance) => [
        balance.employeeId.toString(),
        balance,
      ])
    );

    const result = employees.map((employee) => ({
      employee,
      leaveBalance:
        balanceMap.get(employee._id.toString()) || {
          casualLeave: 0,
          sickLeave: 0,
          paidLeave: 0,
          compOff: 0,
          extraLeaveTaken: 0,
          unpaidLeavesByMonth: [],
        },
    }));

    return res.status(200).json({
      success: true,
      count: result.length,
      employees: result,
    });
  } catch (error) {
    console.error("Get All Employee Leave Balances Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch employee leave balances.",
      error: error.message,
    });
  }
};
export const getMyLeaveBalance = async (req, res) => {
  try {
    const employeeId = req.user?.id;
    const companyId = req.user?.companyId;

    if (!employeeId || !companyId) {
      return res.status(401).json({
        success: false,
        message: "Employee or company information missing.",
      });
    }

    const balance = await getMyLeaveBalanceData({
      employeeId,
      companyId,
    });

    return res.status(200).json({
      success: true,
      data: balance,
    });
  } catch (error) {
    console.error("Get My Leave Balance Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch leave balance.",
      error: error.message,
    });
  }
};

// =====================================================
// GET CURRENT YEAR COMPANY LEAVE SUMMARY
// Counts approved leave days by leave type
// =====================================================

export const getCompanyCurrentYearLeaveSummary = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return sendError(res, 400, "Invalid company ID.");
    }

    // Current year according to IST
    const currentYear = new Date().toLocaleString("en-US", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
    });

    const startDate = new Date(
      `${currentYear}-01-01T00:00:00+05:30`
    );

    const endDate = new Date(
      `${Number(currentYear) + 1}-01-01T00:00:00+05:30`
    );

    const summary = await LeaveRequest.aggregate([
      {
        $match: {
          companyId: new mongoose.Types.ObjectId(companyId),
          status: "Approved",
        },
      },
      {
        $unwind: "$leaveDates",
      },
      {
        $match: {
          "leaveDates.date": {
            $gte: startDate,
            $lt: endDate,
          },
        },
      },
      {
        $group: {
          _id: "$_id",

          leaveType: {
            $first: "$leaveType",
          },

          unpaidDays: {
            $first: {
              $ifNull: ["$unpaidDays", 0],
            },
          },

          leaveDays: {
            $sum: {
              $cond: [
                { $eq: ["$leaveDates.dayType", "Half Day"] },
                0.5,
                1,
              ],
            },
          },
        },
      },
      {
        $group: {
          _id: "$leaveType",

          totalDays: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $eq: ["$leaveType", null] },
                    { $eq: ["$leaveType", ""] },
                    { $eq: ["$leaveType", "Unpaid Leave"] },
                  ],
                },
                "$unpaidDays",
                "$leaveDays",
              ],
            },
          },
        },
      },
    ]);

    const result = {
      year: Number(currentYear),
      casualLeave: 0,
      sickLeave: 0,
      paidLeave: 0,
      unpaidLeave: 0,
      compOff: 0,
      totalLeaveDays: 0,
    };

    summary.forEach((item) => {
      switch (item._id) {
        case "Casual Leave":
          result.casualLeave = item.totalDays;
          break;

        case "Sick Leave":
          result.sickLeave = item.totalDays;
          break;

        case "Paid Leave":
          result.paidLeave = item.totalDays;
          break;

        case "Comp-Off":
          result.compOff = item.totalDays;
          break;

        case "Unpaid Leave":
        case null:
        case "":
          result.unpaidLeave = item.totalDays;
          break;
      }
    });

    result.totalLeaveDays =
      result.casualLeave +
      result.sickLeave +
      result.paidLeave +
      result.unpaidLeave +
      result.compOff;

    return res.status(200).json({
      success: true,
      message: "Current year leave summary fetched successfully.",
      data: result,
    });
  } catch (error) {
    console.error("Get Company Current Year Leave Summary Error:", error);

    return sendError(res, 500, error.message);
  }
};

export const updateEmployeeLeaveBalance = async (req, res) => {
  try {
    // Verify Admin or Super Admin
    if (!["superadmin", "admin"].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Only Admin or Super Admin can update leave balances.",
      });
    }

    // Company ID from superAdminCompanyAuth middleware
    const companyId = req.companyId;

    const { employeeId, field, value, month } = req.body;

    if (
      !companyId ||
      !mongoose.Types.ObjectId.isValid(employeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee or company information.",
      });
    }

    // Verify employee belongs to selected company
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

    // Validate numeric value
    const numericValue = Number(value);

    if (
  value === undefined ||
  value === null ||
  value === "" ||
  !Number.isFinite(numericValue)
) {
  return res.status(400).json({
    success: false,
    message: "Leave balance must be a valid number.",
  });
}

// Zero is allowed for normal leave balances.
// But unpaid leave adjustment must be non-zero.
if (field === "unpaidLeavesByMonth" && numericValue === 0) {
  return res.status(400).json({
    success: false,
    message: "Unpaid leave adjustment must be non-zero.",
  });
}

    // Allowed normal leave balance fields
    const allowedFields = [
      "casualLeave",
      "sickLeave",
      "paidLeave",
      "compOff",
    ];

    // Find or create LeaveBalance
    let leaveBalance = await LeaveBalance.findOne({
      employeeId,
      companyId,
    });

    if (!leaveBalance) {
      leaveBalance = new LeaveBalance({
        employeeId,
        companyId,
      });
    }

    // Update normal leave balance fields
    if (allowedFields.includes(field)) {
      if (numericValue < 0) {
        return res.status(400).json({
          success: false,
          message: "Leave balance cannot be negative.",
        });
      }

      leaveBalance[field] = numericValue;
    }

    // Update month-wise unpaid leave
    else if (field === "unpaidLeavesByMonth") {
      if (
        typeof month !== "string" ||
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
      ) {
        return res.status(400).json({
          success: false,
          message:
            "A valid month is required in YYYY-MM format for unpaid leave.",
        });
      }

      if (!Array.isArray(leaveBalance.unpaidLeavesByMonth)) {
        leaveBalance.unpaidLeavesByMonth = [];
      }

      // Get current month in Kolkata timezone
      const currentMonth = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
      }).format(new Date());

      // Find existing month's unpaid leave
      const existingMonth = leaveBalance.unpaidLeavesByMonth.find(
        (item) => item.month === month
      );

      const currentDays = existingMonth?.days || 0;
      const updatedDays = currentDays + numericValue;

      // Add or deduct unpaid leave
      if (existingMonth) {
        existingMonth.days = updatedDays;
      } else {
        leaveBalance.unpaidLeavesByMonth.push({
          month,
          days: numericValue,
        });
      }

      // Update current month's unpaid leave usage only
      if (month === currentMonth) {
        const updatedExtraLeaveTaken =
          (leaveBalance.extraLeaveTaken || 0) + numericValue;

        leaveBalance.extraLeaveTaken = Math.max(
          0,
          updatedExtraLeaveTaken
        );
      }
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid leave balance field.",
      });
    }

    await leaveBalance.save();

    return res.status(200).json({
      success: true,
      message: "Employee leave balance updated successfully.",
      data: leaveBalance,
    });
  } catch (error) {
    console.error(
      "Super Admin Update Employee Leave Balance Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to update employee leave balance.",
      error: error.message,
    });
  }
};