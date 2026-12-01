
import mongoose from "mongoose";
import Timesheet from "../models/TimesheetModel.js";
import ProfileChangeRequest from "../models/ProfileChangeRequest.js";
import LeaveRequest from "../models/LeaveRequest.js";
import AttendanceRequest from "../models/AttendanceRequest.js";

// =====================================================
// GET DASHBOARD PENDING REQUEST COUNTS
// =====================================================

export const getDashboardPendingRequestCounts = async (req, res) => {
  try {
    const companyId =
      req.user?.role === "superadmin"
        ? req.companyId
        : req.user?.companyId;

    if (
      !companyId ||
      !mongoose.Types.ObjectId.isValid(companyId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    const [
      timesheetCount,
      profileChangeCount,
      attendanceRequestCount,
      leaveCount,
    ] = await Promise.all([
      // Pending Timesheets
      Timesheet.countDocuments({
        companyId,
        approvalStatus: "Pending",
      }),

      // Pending Profile Change Requests
      ProfileChangeRequest.countDocuments({
        companyId,
        status: "Pending",
      }),

      // Pending Attendance Requests
      AttendanceRequest.countDocuments({
        companyId,
        status: "Pending",
      }),

      // Pending Leave Requests
      LeaveRequest.countDocuments({
        companyId,
        status: "Pending",
      }),
    ]);

    // Profile Change + Attendance Requests
    const attendanceCount =
      profileChangeCount + attendanceRequestCount;

    return res.status(200).json({
      success: true,
      counts: {
        timesheet: timesheetCount,
        leave: leaveCount,
        attendance: attendanceCount,
        total:
          timesheetCount +
          leaveCount +
          attendanceCount,
      },
    });
  } catch (error) {
    console.error(
      "Dashboard Pending Request Counts Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Failed to fetch pending request counts.",
    });
  }
};
