import mongoose from "mongoose";
import Attendance from "../models/Attendance.js";
import Employee from "../models/Employee.js";
import AttendanceRequest from "../models/AttendanceRequest.js";
import Holiday from "../models/Holiday.js";
import Department from "../models/Department.js";

const isAdminOrSuperAdmin = (req) =>
  ["admin", "superadmin"].includes(req.user?.role);

const getCompanyId = (req) => {
  const companyId = isAdminOrSuperAdmin(req)
    ? req.companyId
    : req.user?.role === "employee"
      ? req.user?.companyId
      : null;

  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    return null;
  }

  return String(companyId);
};

// Get today's date in India timezone
const getTodayDate = () => {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
};

// =====================================================
// GET ATTENDANCE VIEWER ACCESS
// HR / HEAD RECRUITER / SUPER ADMIN = COMPANY-WIDE
// ORDINARY EMPLOYEE = OWN ATTENDANCE ONLY
// =====================================================
const getAttendanceViewer = async (req, companyId) => {
  if (isAdminOrSuperAdmin(req)) {
    return {
      success: true,
      isCompanyWide: true,
      employee: null,
    };
  }

  if (req.user?.role !== "employee" || !req.user?.id) {
    return {
      success: false,
      status: 403,
      message: "You are not authorized to view attendance.",
    };
  }

  const employee = await Employee.findOne({
    _id: req.user.id,
    companyId,
    status: "active",
  })
    .select("name empId email departmentId roleId")
    .populate("departmentId", "departmentName")
    .populate("roleId", "roleName");

  if (!employee) {
    return {
      success: false,
      status: 404,
      message: "Active employee not found.",
    };
  }

  const roleName = employee.roleId?.roleName
    ?.trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  const isHR = ["hr", "head recruiter"].includes(roleName);

  return {
    success: true,
    isCompanyWide: isHR,
    employee,
  };
};

// =====================================================
// CHECK IN — LOGGED-IN EMPLOYEE
// =====================================================
export const checkIn = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    let employeeId;

    if (req.user?.role === "employee") {
      employeeId = req.user.id;
    } else if (req.user?.role === "superadmin") {
      employeeId = req.body.employeeId;

      if (!employeeId || !mongoose.Types.ObjectId.isValid(employeeId)) {
        return res.status(400).json({
          success: false,
          message: "Valid employee ID is required.",
        });
      }
    }

    if (!employeeId) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication required.",
      });
    }

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
      status: "active",
    }).select("_id companyId status");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found in this company.",
      });
    }

    const attendanceDate = getTodayDate();

    const existingAttendance = await Attendance.findOne({
      employeeId: employee._id,
      companyId,
      attendanceDate,
    });

    if (existingAttendance) {
      return res.status(409).json({
        success: false,
        message: "You have already checked in today.",
        attendance: existingAttendance,
      });
    }

    const attendance = await Attendance.create({
      employeeId: employee._id,
      companyId,
      attendanceDate,
      checkIn: new Date(),
      status: "Incomplete",
    });

    return res.status(201).json({
      success: true,
      message: "Check-in successful.",
      attendance,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "You have already checked in today.",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to check in.",
    });
  }
};

// =====================================================
// CHECK OUT — LOGGED-IN EMPLOYEE
// =====================================================
export const checkOut = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    let employeeId;

    if (req.user?.role === "employee") {
      employeeId = req.user.id;
    } else if (req.user?.role === "superadmin") {
      employeeId = req.body.employeeId;

      if (!employeeId || !mongoose.Types.ObjectId.isValid(employeeId)) {
        return res.status(400).json({
          success: false,
          message: "Valid employee ID is required.",
        });
      }
    }

    if (!employeeId) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication required.",
      });
    }

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
      status: "active",
    }).select("_id");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found in this company.",
      });
    }

    const attendanceDate = getTodayDate();

    const attendance = await Attendance.findOne({
      employeeId: employee._id,
      companyId,
      attendanceDate,
    });

    if (!attendance) {
      return res.status(404).json({
        success: false,
        message: "Please check in before checking out.",
      });
    }

    if (attendance.checkOut) {
      return res.status(409).json({
        success: false,
        message: "You have already checked out today.",
        attendance,
      });
    }

    attendance.checkOut = new Date();
    attendance.status = "Present";

    await attendance.save();

    return res.status(200).json({
      success: true,
      message: "Check-out successful.",
      attendance,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to check out.",
    });
  }
};

// =====================================================
// GET ATTENDANCE BY DATE
// HR / HEAD RECRUITER / SUPER ADMIN = COMPANY-WIDE
// ORDINARY EMPLOYEE = OWN ATTENDANCE ONLY
// =====================================================
export const getAttendanceByDate = async (req, res) => {
  try {
    const { date } = req.query;
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    const isValidDate = (value) => {
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const parsedDate = new Date(`${value}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === value
      );
    };

    if (!isValidDate(date)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid date in YYYY-MM-DD format.",
      });
    }

    const viewer = await getAttendanceViewer(req, companyId);

    if (!viewer.success) {
      return res.status(viewer.status).json({
        success: false,
        message: viewer.message,
      });
    }

    // STEP 1: Get employees according to viewer permission.
    let employees = [];

    if (viewer.isCompanyWide) {
      employees = await Employee.find({
        companyId,
        status: "active",
      })
        .select("name empId email departmentId roleId")
        .populate("departmentId", "departmentName")
        .populate("roleId", "roleName")
        .sort({ name: 1 });
    } else {
      employees = [viewer.employee];
    }

    // STEP 2: Get attendance records.
    const employeeIds = employees.map((employee) => employee._id);

    const attendanceRecords = await Attendance.find({
      companyId,
      attendanceDate: date,
      employeeId: {
        $in: employeeIds,
      },
    });

    // STEP 3: Create attendance map.
    const attendanceMap = new Map();

    attendanceRecords.forEach((attendance) => {
      attendanceMap.set(
        String(attendance.employeeId),
        attendance
      );
    });

    // STEP 4: Create final records.
    const records = employees.map((employee) => {
      const attendance = attendanceMap.get(
        String(employee._id)
      ) || null;

      return {
        employee,
        attendance,
        checkIn: attendance?.checkIn || null,
        checkOut: attendance?.checkOut || null,
        status: !attendance
          ? "Not Checked In"
          : attendance.checkOut
            ? "Checked Out"
            : "Checked In",
      };
    });

    return res.status(200).json({
      success: true,
      isCompanyWide: viewer.isCompanyWide,
      date,
      totalEmployees: employees.length,
      checkedIn: records.filter((item) => item.checkIn).length,
      checkedOut: records.filter((item) => item.checkOut).length,
      notCheckedIn: records.filter((item) => !item.checkIn).length,
      records,
    });
  } catch (error) {
    console.error("Get Attendance By Date Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch attendance.",
    });
  }
};

// =====================================================
// GET MY ATTENDANCE — LOGGED-IN EMPLOYEE
// =====================================================
export const getMyAttendance = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    let employeeId;

    if (req.user?.role === "employee") {
      employeeId = req.user.id;
    } else if (req.user?.role === "superadmin") {
      employeeId = req.query.employeeId;

      if (!employeeId || !mongoose.Types.ObjectId.isValid(employeeId)) {
        return res.status(400).json({
          success: false,
          message: "Valid employee ID is required.",
        });
      }
    }

    if (!employeeId) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication required.",
      });
    }

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
      status: "active",
    }).select("_id");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found in this company.",
      });
    }

    const attendance = await Attendance.find({
      employeeId: employee._id,
      companyId,
    }).sort({ attendanceDate: -1 });

    return res.status(200).json({
      success: true,
      attendance,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch attendance.",
    });
  }
};


// =====================================================
// GET ATTENDANCE BY DATE RANGE
// startDate and endDate are inclusive
// HR / HEAD RECRUITER / SUPER ADMIN = COMPANY-WIDE
// ORDINARY EMPLOYEE = OWN ATTENDANCE ONLY
// =====================================================
export const getAttendanceByDateRange = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    const isValidDate = (value) => {
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const parsedDate = new Date(`${value}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === value
      );
    };

    if (!isValidDate(startDate) || !isValidDate(endDate)) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide valid startDate and endDate in YYYY-MM-DD format.",
      });
    }

    if (startDate > endDate) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be after end date.",
      });
    }

    const viewer = await getAttendanceViewer(req, companyId);

    if (!viewer.success) {
      return res.status(viewer.status).json({
        success: false,
        message: viewer.message,
      });
    }

    // STEP 1: Get employees according to viewer permission.
    let employees = [];

    if (viewer.isCompanyWide) {
      employees = await Employee.find({
        companyId,
        status: "active",
      })
        .select("name empId email departmentId roleId")
        .populate("departmentId", "departmentName")
        .populate("roleId", "roleName")
        .sort({ name: 1 });
    } else {
      employees = [viewer.employee];
    }

    // STEP 2: Get employee IDs.
    const employeeIds = employees.map((employee) => employee._id);

    // STEP 3: Get attendance records for selected date range.
    const attendanceRecords = await Attendance.find({
      companyId,
      employeeId: {
        $in: employeeIds,
      },
      attendanceDate: {
        $gte: startDate,
        $lte: endDate,
      },
    }).sort({
      attendanceDate: 1,
    });

    // STEP 4: Group attendance records by employee.
    const attendanceMap = new Map();

    attendanceRecords.forEach((attendance) => {
      const employeeKey = String(attendance.employeeId);

      if (!attendanceMap.has(employeeKey)) {
        attendanceMap.set(employeeKey, []);
      }

      attendanceMap.get(employeeKey).push(attendance);
    });

    // STEP 5: Create final records.
    const records = employees.map((employee) => {
      const attendance =
        attendanceMap.get(String(employee._id)) || [];

      return {
        employee,
        attendance,
        totalAttendanceDays: attendance.length,
        checkedInDays: attendance.filter(
          (item) => item.checkIn
        ).length,
        checkedOutDays: attendance.filter(
          (item) => item.checkOut
        ).length,
      };
    });

    return res.status(200).json({
      success: true,
      isCompanyWide: viewer.isCompanyWide,
      startDate,
      endDate,
      totalEmployees: employees.length,
      totalAttendanceRecords: attendanceRecords.length,
      records,
    });
  } catch (error) {
    console.error("Get Attendance By Date Range Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to fetch attendance by date range.",
    });
  }
};


// =====================================================
// GET ATTENDANCE BY MONTH
// month: 1-12, year: YYYY
// HR / HEAD RECRUITER / SUPER ADMIN = COMPANY-WIDE
// ORDINARY EMPLOYEE = OWN ATTENDANCE ONLY
// =====================================================
export const getAttendanceByMonth = async (req, res) => {
  try {
    const { month, year } = req.query;
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    const selectedMonth = Number(month);
    const selectedYear = Number(year);

    if (
      !month ||
      !year ||
      !Number.isInteger(selectedMonth) ||
      selectedMonth < 1 ||
      selectedMonth > 12 ||
      !Number.isInteger(selectedYear) ||
      selectedYear < 1000 ||
      selectedYear > 9999
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid month (1-12) and year.",
      });
    }

    // STEP 1: Calculate month date range.
    const monthString = String(selectedMonth).padStart(2, "0");

    const startDate = `${selectedYear}-${monthString}-01`;

    const lastDay = new Date(
      Date.UTC(selectedYear, selectedMonth, 0)
    ).getUTCDate();

    const endDate =
      `${selectedYear}-${monthString}-${String(lastDay).padStart(2, "0")}`;

    // STEP 2: Check viewer permission.
    const viewer = await getAttendanceViewer(req, companyId);

    if (!viewer.success) {
      return res.status(viewer.status).json({
        success: false,
        message: viewer.message,
      });
    }

    // STEP 3: Get employees according to viewer permission.
    let employees = [];

    if (viewer.isCompanyWide) {
      employees = await Employee.find({
        companyId,
        status: "active",
      })
        .select("name empId email departmentId roleId")
        .populate("departmentId", "departmentName")
        .populate("roleId", "roleName")
        .sort({ name: 1 });
    } else {
      employees = [viewer.employee];
    }

    // STEP 4: Get employee IDs.
    const employeeIds = employees.map((employee) => employee._id);

    // STEP 5: Get monthly attendance records.
    const attendanceRecords = await Attendance.find({
      companyId,
      employeeId: {
        $in: employeeIds,
      },
      attendanceDate: {
        $gte: startDate,
        $lte: endDate,
      },
    }).sort({
      attendanceDate: 1,
    });

    // STEP 6: Group attendance records by employee.
    const attendanceMap = new Map();

    attendanceRecords.forEach((attendance) => {
      const employeeKey = String(attendance.employeeId);

      if (!attendanceMap.has(employeeKey)) {
        attendanceMap.set(employeeKey, []);
      }

      attendanceMap.get(employeeKey).push(attendance);
    });

    // STEP 7: Create final records.
    const records = employees.map((employee) => {
      const attendance =
        attendanceMap.get(String(employee._id)) || [];

      return {
        employee,
        attendance,
        totalAttendanceDays: attendance.length,
        checkedInDays: attendance.filter(
          (item) => item.checkIn
        ).length,
        checkedOutDays: attendance.filter(
          (item) => item.checkOut
        ).length,
      };
    });

    return res.status(200).json({
      success: true,
      isCompanyWide: viewer.isCompanyWide,
      month: selectedMonth,
      year: selectedYear,
      startDate,
      endDate,
      totalDays: lastDay,
      totalEmployees: employees.length,
      totalAttendanceRecords: attendanceRecords.length,
      records,
    });
  } catch (error) {
    console.error("Get Attendance By Month Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to fetch monthly attendance.",
    });
  }
};

// =====================================================
// HR UPDATE / ADD EMPLOYEE ATTENDANCE TIME
// =====================================================
export const updateEmployeeAttendanceTime = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    // Only HR / Head Recruiter employee can update attendance.
    if (req.user?.role !== "employee") {
      return res.status(403).json({
        success: false,
        message: "Only HR can modify employee attendance.",
      });
    }

    const hr = await Employee.findOne({
      _id: req.user.id,
      companyId,
      status: "active",
    })
      .populate("roleId", "roleName")
      .select("_id roleId");

    const roleName = hr?.roleId?.roleName?.trim().toLowerCase();

    if (!hr || !["hr", "head recruiter"].includes(roleName)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to modify attendance.",
      });
    }

    const { employeeId, date, checkInTime, checkOutTime } = req.body;

    if (
      !employeeId ||
      !mongoose.Types.ObjectId.isValid(employeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid employee ID is required.",
      });
    }

    // Validate date
    const isValidDate = (value) => {
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }

      const parsed = new Date(`${value}T00:00:00.000Z`);

      return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value
      );
    };

    if (!isValidDate(date)) {
      return res.status(400).json({
        success: false,
        message: "Valid date in YYYY-MM-DD format is required.",
      });
    }

    // At least one time must be provided.
    if (checkInTime === undefined && checkOutTime === undefined) {
      return res.status(400).json({
        success: false,
        message: "Please provide check-in or check-out time.",
      });
    }

    // Validate time format
    const isValidTime = (value) =>
      typeof value === "string" &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

    if (
      checkInTime !== undefined &&
      !isValidTime(checkInTime)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid check-in time. Use HH:mm format.",
      });
    }

    if (
      checkOutTime !== undefined &&
      !isValidTime(checkOutTime)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid check-out time. Use HH:mm format.",
      });
    }

    // Verify employee belongs to the same company.
    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
      status: "active",
    }).select("_id name empId");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found in this company.",
      });
    }

    // Convert India local date and time into Date objects.
    const createIndiaDateTime = (time) => {
      if (time === null) return null;

      return new Date(`${date}T${time}:00+05:30`);
    };

    // Find existing attendance or create a new one.
    let attendance = await Attendance.findOne({
      employeeId: employee._id,
      companyId,
      attendanceDate: date,
    });

    if (!attendance) {
      attendance = new Attendance({
        employeeId: employee._id,
        companyId,
        attendanceDate: date,
      });
    }

    // Update only the fields provided by HR.
    if (checkInTime !== undefined) {
      attendance.checkIn = createIndiaDateTime(checkInTime);
    }

    if (checkOutTime !== undefined) {
      attendance.checkOut = createIndiaDateTime(checkOutTime);
    }

    // Checkout cannot be earlier than or equal to check-in.
    if (
      attendance.checkIn &&
      attendance.checkOut &&
      attendance.checkOut <= attendance.checkIn
    ) {
      return res.status(400).json({
        success: false,
        message: "Check-out time must be later than check-in time.",
      });
    }

    attendance.status = attendance.checkOut
      ? "Present"
      : "Incomplete";

    await attendance.save();

    return res.status(200).json({
      success: true,
      message: "Employee attendance updated successfully.",
      employee: {
        employeeId: employee._id,
        name: employee.name,
        empId: employee.empId,
      },
      attendance,
    });
  } catch (error) {
    console.error("Update Employee Attendance Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update employee attendance.",
    });
  }
};

// =====================================================
// GET LAST 18 CHECK-IN DAYS WORKING HOURS REPORT
// EMPLOYEE = OWN REPORT
// SUPER ADMIN = SELECTED EMPLOYEE REPORT
// =====================================================
export const getLast18DaysWorkingReport = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    let employeeId;

    // Logged-in employee
    if (req.user?.role === "employee") {
      employeeId = req.user.id;
    }

    // Super Admin
    else if (req.user?.role === "superadmin") {
      employeeId = req.query.employeeId || req.body.employeeId;

      if (
        !employeeId ||
        !mongoose.Types.ObjectId.isValid(employeeId)
      ) {
        return res.status(400).json({
          success: false,
          message: "Valid employee ID is required.",
        });
      }
    }

    if (!employeeId) {
      return res.status(401).json({
        success: false,
        message: "Employee authentication required.",
      });
    }

    // Verify employee belongs to this company
    const employee = await Employee.findOne({
      _id: employeeId,
      companyId,
      status: "active",
    }).select("_id name empId");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found in this company.",
      });
    }

    // =====================================================
    // GRAPH: GET LATEST 18 ATTENDANCE RECORDS
    // Today's attendance is included.
    // =====================================================

    const attendanceRecords = await Attendance.find({
      employeeId: employee._id,
      companyId,
      checkIn: {
        $ne: null,
        $exists: true,
      },
    })
      .sort({
        attendanceDate: -1,
        checkIn: -1,
      })
      .limit(18)
      .lean();

    const now = new Date();

    // India current date
    const today = getTodayDate();

    // =====================================================
    // GRAPH RECORD CALCULATIONS
    // =====================================================

    const records = attendanceRecords.map((attendance) => {
      const checkIn = attendance.checkIn
        ? new Date(attendance.checkIn)
        : null;

      const checkOut = attendance.checkOut
        ? new Date(attendance.checkOut)
        : null;

      let workingMinutes = null;
      let isRunning = false;

      const TIFFIN_BREAK_MINUTES = 45;

      if (checkIn && checkOut) {
        const totalMinutes = Math.floor(
          (checkOut.getTime() - checkIn.getTime()) / 60000
        );

        workingMinutes = Math.max(
          0,
          totalMinutes - TIFFIN_BREAK_MINUTES
        );
      }

      // Today's attendance is still running
      else if (
        checkIn &&
        !checkOut &&
        attendance.attendanceDate === today
      ) {
        const totalMinutes = Math.floor(
          (now.getTime() - checkIn.getTime()) / 60000
        );

        workingMinutes = Math.max(
          0,
          totalMinutes - TIFFIN_BREAK_MINUTES
        );

        isRunning = true;
      }

      const hours =
        workingMinutes !== null
          ? Math.floor(workingMinutes / 60)
          : null;

      const minutes =
        workingMinutes !== null
          ? workingMinutes % 60
          : null;

      return {
        attendanceId: attendance._id,
        attendanceDate: attendance.attendanceDate,
        checkIn,
        checkOut,
        workingMinutes,
        workingHours:
          workingMinutes !== null
            ? `${hours}h ${String(minutes).padStart(2, "0")}m`
            : null,
        decimalHours:
          workingMinutes !== null
            ? Number((workingMinutes / 60).toFixed(2))
            : null,
        isRunning,
        status: isRunning
          ? "Running"
          : checkOut
            ? "Completed"
            : "Incomplete",
      };
    });

    // Reverse so the graph shows oldest → newest
    records.reverse();

    // =====================================================
    // EXISTING SUMMARY CALCULATIONS
    // =====================================================

    const completedRecords = records.filter(
      (record) => record.workingMinutes !== null
    );

    const totalWorkingMinutes = completedRecords.reduce(
      (total, record) => total + record.workingMinutes,
      0
    );

// =====================================================
// DAILY AVERAGE
//
// Today is COMPLETELY excluded until checkout.
// After checkout, today can be included.
// Always fetch the latest 18 COMPLETED records.
// =====================================================

// Check whether today's attendance has been checked out
const todayAttendance = await Attendance.findOne({
  employeeId: employee._id,
  companyId,
  attendanceDate: today,
})
  .select("checkOut")
  .lean();

const isTodayCheckedOut = Boolean(todayAttendance?.checkOut);

// Build query
const dailyAverageQuery = {
  employeeId: employee._id,
  companyId,

  checkIn: {
    $ne: null,
    $exists: true,
  },

  // Only completed attendance records
  checkOut: {
    $ne: null,
    $exists: true,
  },
};

// If today is NOT checked out, exclude today's date completely.
// If today IS checked out, today's record can be included.
if (!isTodayCheckedOut) {
  dailyAverageQuery.attendanceDate = {
    $ne: today,
  };
}

// IMPORTANT:
// Filter completed records in MongoDB BEFORE applying limit(18).
const dailyAverageRecords = await Attendance.find(
  dailyAverageQuery
)
  .sort({
    attendanceDate: -1,
    checkIn: -1,
  })
  .limit(18)
  .lean();

// Calculate total working minutes
const dailyAverageTotalMinutes = dailyAverageRecords.reduce(
  (total, record) => {
    const checkIn = new Date(record.checkIn);
    const checkOut = new Date(record.checkOut);

    const totalMinutes = Math.floor(
      (checkOut.getTime() - checkIn.getTime()) / 60000
    );

    const workingMinutes = Math.max(
      0,
      totalMinutes - 45
    );

    return total + workingMinutes;
  },
  0
);

// Calculate average
const averageWorkingMinutes =
  dailyAverageRecords.length > 0
    ? Math.round(
        dailyAverageTotalMinutes / dailyAverageRecords.length
      )
    : 0;

    // =====================================================
    // EXISTING CALCULATIONS UNCHANGED
    // =====================================================

    const daysAtLeast8Hours = completedRecords.filter(
      (record) => record.workingMinutes >= 480
    ).length;

    const daysUnder8Hours = completedRecords.filter(
      (record) => record.workingMinutes < 480
    ).length;

    const formatMinutes = (minutes) => {
      const hours = Math.floor(minutes / 60);
      const remainingMinutes = minutes % 60;

      return `${hours}h ${String(remainingMinutes).padStart(2, "0")}m`;
    };

    return res.status(200).json({
      success: true,

      employee: {
        _id: employee._id,
        name: employee.name,
        empId: employee.empId,
      },

      totalDays: records.length,

      totalWorkingMinutes,
      totalWorkingHours: formatMinutes(totalWorkingMinutes),

      averageWorkingMinutes,
      averageWorkingHours: formatMinutes(
        averageWorkingMinutes
      ),

      daysAtLeast8Hours,
      daysUnder8Hours,

      targetHours: 8,

      // All latest 18 records remain available for the graph.
      records,
    });
  } catch (error) {
    console.error(
      "Get Last 18 Days Working Report Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Failed to fetch last 18 days working report.",
    });
  }
};


// =====================================================
// REQUEST FOR HR ATTENDANCE
// EMPLOYEE CAN SEND MULTIPLE REQUESTS PER DAY
// The request is saved against the attendance date sent
// in req.body.date (YYYY-MM-DD). If no date is sent, today's
// date (India timezone) is used.
// =====================================================

// Accepts only a real calendar date in YYYY-MM-DD format.
const isValidDateKey = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

export const requestForHRAttendance = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    // Only logged-in employee can send a request.
    if (req.user?.role !== "employee" || !req.user?.id) {
      return res.status(403).json({
        success: false,
        message: "Only employees can send HR attendance requests.",
      });
    }

    const comment =
      typeof req.body.comment === "string"
        ? req.body.comment.trim()
        : "";

    if (!comment) {
      return res.status(400).json({
        success: false,
        message: "Please provide a comment for HR.",
      });
    }

    // Attendance date: use the selected row's date, otherwise today.
    const todayDate = getTodayDate();
    const requestedDate = req.body.date;

    let attendanceDate = todayDate;

    if (
      requestedDate !== undefined &&
      requestedDate !== null &&
      requestedDate !== ""
    ) {
      if (!isValidDateKey(requestedDate)) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid attendance date (YYYY-MM-DD).",
        });
      }

      // YYYY-MM-DD strings compare correctly as plain strings.
      if (requestedDate > todayDate) {
        return res.status(400).json({
          success: false,
          message: "HR attendance request cannot be sent for a future date.",
        });
      }

      attendanceDate = requestedDate;
    }

    // Verify active employee.
    const employee = await Employee.findOne({
      _id: req.user.id,
      companyId,
      status: "active",
    }).select("_id companyId");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Active employee not found in this company.",
      });
    }

    // Create attendance if it doesn't exist for that date.
    // Also push the request comment into Attendance model.
    const attendance = await Attendance.findOneAndUpdate(
      {
        employeeId: employee._id,
        companyId,
        attendanceDate,
      },
      {
        $setOnInsert: {
          employeeId: employee._id,
          companyId,
          attendanceDate,
        },
        $push: {
          requestForHRAttendance: comment,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    // Create a separate document for every HR attendance request.
    const attendanceRequest = await AttendanceRequest.create({
      employeeId: attendance.employeeId,
      companyId: attendance.companyId,
      attendanceDate: attendance.attendanceDate,
      request: comment,
    });

    return res.status(200).json({
      success: true,
      message: "Attendance request sent to HR successfully.",
      attendance,
      attendanceRequest,
    });

  } catch (error) {
    console.error("Request For HR Attendance Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to send HR attendance request.",
    });
  }
};

export const updateAttendanceRequestStatus = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { status, isSubmitted, request } = req.body;

    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid attendance request ID.",
      });
    }

    if (
      isSubmitted !== undefined &&
      typeof isSubmitted !== "boolean"
    ) {
      return res.status(400).json({
        success: false,
        message: "isSubmitted must be a boolean value.",
      });
    }

    // A submitted request must always be marked Done.
    const finalStatus =
      isSubmitted === true ? "Done" : status;

    if (!["Pending", "Done"].includes(finalStatus)) {
      return res.status(400).json({
        success: false,
        message: "Status must be either Pending or Done.",
      });
    }

    const updateData = {
      status: finalStatus,
    };

    if (isSubmitted !== undefined) {
      updateData.isSubmitted = isSubmitted;
    }

    // Update description when provided.
    if (typeof request === "string") {
      updateData.request = request.trim();
    }

    const attendanceRequest =
      await AttendanceRequest.findOneAndUpdate(
        {
          _id: requestId,
          companyId,
        },
        {
          $set: updateData,
        },
        {
          new: true,
          runValidators: true,
        }
      );

    if (!attendanceRequest) {
      return res.status(404).json({
        success: false,
        message: "Attendance request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        isSubmitted === true
          ? "Attendance request submitted successfully."
          : `Attendance request status updated to ${finalStatus} successfully.`,
      attendanceRequest,
    });

  } catch (error) {
    console.error("Update Attendance Request Status Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to update attendance request status.",
    });
  }
};

export const getAllAttendanceRequests = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    // Fetch only requests that are not submitted.
    // Old documents without isSubmitted will also be included.
    const requests = await AttendanceRequest.find({
      companyId,
      isSubmitted: { $ne: true },
    })
      .populate("employeeId", "name empId profilePic")
      .sort({ createdAt: -1 })
      .lean();

    // Fetch matching attendance records.
    const employeeIds = [
      ...new Set(
        requests
          .filter((request) => request.employeeId?._id)
          .map((request) => String(request.employeeId._id))
      ),
    ];

    const attendanceRecords = await Attendance.find({
      companyId,
      employeeId: { $in: employeeIds },
      attendanceDate: {
        $in: requests.map((request) => request.attendanceDate),
      },
    }).lean();

    const attendanceMap = new Map();

    attendanceRecords.forEach((attendance) => {
      attendanceMap.set(
        `${String(attendance.employeeId)}_${attendance.attendanceDate}`,
        attendance
      );
    });

    const updatedRequests = requests.map((request) => ({
      ...request,
      attendance:
        attendanceMap.get(
          `${String(request.employeeId?._id)}_${request.attendanceDate}`
        ) || null,
    }));

    return res.status(200).json({
      success: true,
      totalRequests: updatedRequests.length,
      requests: updatedRequests,
    });

  } catch (error) {
    console.error("Get All Attendance Requests Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to fetch attendance requests.",
    });
  }
};
export const getMyAttendanceRequestHistory = async (req, res) => {
  try {
    const employeeId = req.user.id;
    const companyId = req.user.companyId;
    const { attendanceDate } = req.query;

    if (!attendanceDate) {
      return res.status(400).json({
        success: false,
        message: "Attendance date is required.",
      });
    }

    const requests = await AttendanceRequest.find({
      employeeId,
      companyId,
      attendanceDate,
    })
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      totalRequests: requests.length,
      requests,
    });
  } catch (error) {
    console.error("Get My Attendance Request History Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to fetch attendance request history.",
    });
  }
};

export const deleteAttendanceRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid attendance request ID.",
      });
    }

    const attendanceRequest =
      await AttendanceRequest.findOneAndDelete({
        _id: requestId,
        companyId,
      });

    if (!attendanceRequest) {
      return res.status(404).json({
        success: false,
        message: "Attendance request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Attendance request deleted successfully.",
      attendanceRequest,
    });

  } catch (error) {
    console.error("Delete Attendance Request Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Failed to delete attendance request.",
    });
  }
};
// =====================================================
// GET DAILY ATTENDANCE PERCENTAGE BY MONTH
// HR / HEAD RECRUITER / SUPER ADMIN ONLY
// Sunday = "Sunday"
// Company Holiday = "Holiday"
// =====================================================

export const getMonthlyDailyAttendancePercentage = async (req, res) => {
  try {
    const { month, year } = req.query;
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    const selectedMonth = Number(month);
    const selectedYear = Number(year);

    if (
      !month ||
      !year ||
      !Number.isInteger(selectedMonth) ||
      selectedMonth < 1 ||
      selectedMonth > 12 ||
      !Number.isInteger(selectedYear) ||
      selectedYear < 1000 ||
      selectedYear > 9999
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid month (1-12) and year.",
      });
    }

    // Only HR / Head Recruiter / Super Admin
    const viewer = await getAttendanceViewer(req, companyId);

    if (!viewer.success) {
      return res.status(viewer.status).json({
        success: false,
        message: viewer.message,
      });
    }

    if (!viewer.isCompanyWide) {
      return res.status(403).json({
        success: false,
        message: "Only HR, Head Recruiter or Super Admin can view this report.",
      });
    }

    // Month date range
    const monthString = String(selectedMonth).padStart(2, "0");

    const startDate = `${selectedYear}-${monthString}-01`;

    const totalDays = new Date(
      Date.UTC(selectedYear, selectedMonth, 0)
    ).getUTCDate();

    const endDate =
      `${selectedYear}-${monthString}-${String(totalDays).padStart(2, "0")}`;

    // Get all active employees
    const employees = await Employee.find({
      companyId,
      status: "active",
    }).select("_id");

    const employeeIds = employees.map((employee) => employee._id);
    const totalEmployees = employees.length;

    // India timezone date range for Holiday Date field
    const nextMonthStart = new Date(
      Date.UTC(selectedYear, selectedMonth, 1)
    );

    const nextMonthStartKey =
      `${nextMonthStart.getUTCFullYear()}-${String(
        nextMonthStart.getUTCMonth() + 1
      ).padStart(2, "0")}-01`;

    const holidayStart = new Date(`${startDate}T00:00:00+05:30`);
    const holidayEnd = new Date(`${nextMonthStartKey}T00:00:00+05:30`);

    // Get company holidays for this month
    const holidays = await Holiday.find({
      companyId,
      date: {
        $gte: holidayStart,
        $lt: holidayEnd,
      },
    }).select("holidayName date holidayType");

    // Map holidays by Indian calendar date
    const holidayMap = new Map();

    holidays.forEach((holiday) => {
      const holidayDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(holiday.date);

      holidayMap.set(holidayDate, {
        holidayName: holiday.holidayName,
        holidayType: holiday.holidayType,
      });
    });

    // Get attendance records for the selected month
    const attendanceRecords = await Attendance.find({
      companyId,
      employeeId: {
        $in: employeeIds,
      },
      attendanceDate: {
        $gte: startDate,
        $lte: endDate,
      },
      checkIn: {
        $ne: null,
        $exists: true,
      },
    }).select("employeeId attendanceDate checkIn");

    // Count checked-in employees for each date
    const attendanceCountMap = new Map();

    attendanceRecords.forEach((attendance) => {
      const date = attendance.attendanceDate;

      if (!attendanceCountMap.has(date)) {
        attendanceCountMap.set(date, new Set());
      }

      attendanceCountMap.get(date).add(
        String(attendance.employeeId)
      );
    });

    // Create daily percentage records
    const dailyAttendance = [];

    for (let day = 1; day <= totalDays; day++) {
      const date =
        `${selectedYear}-${monthString}-${String(day).padStart(2, "0")}`;

      // Use UTC only for calendar-day calculation
      const dateObject = new Date(`${date}T00:00:00.000Z`);

      const dayName = dateObject.toLocaleDateString("en-US", {
        weekday: "long",
        timeZone: "UTC",
      });

      const holiday = holidayMap.get(date);

      const presentEmployees =
        attendanceCountMap.get(date)?.size || 0;

      let attendancePercentage = 0;
      let displayValue = 0;
      let dayType = "Working Day";

      // Holiday takes priority if a holiday falls on Sunday
      if (holiday) {
        displayValue = "Holiday";
        dayType = "Holiday";
      } else if (dayName === "Sunday") {
        displayValue = "Sunday";
        dayType = "Sunday";
      } else {
        attendancePercentage =
          totalEmployees > 0
            ? Number(
                ((presentEmployees / totalEmployees) * 100).toFixed(2)
              )
            : 0;

        displayValue = `${attendancePercentage}%`;
      }

      dailyAttendance.push({
        date,
        day: day,
        dayName,
        dayType,
        presentEmployees,
        totalEmployees,
        attendancePercentage:
          dayType === "Working Day"
            ? attendancePercentage
            : null,
        displayValue,
        holidayName: holiday?.holidayName || null,
        holidayType: holiday?.holidayType || null,
      });
    }

    return res.status(200).json({
      success: true,
      month: selectedMonth,
      year: selectedYear,
      startDate,
      endDate,
      totalDays,
      totalEmployees,
      totalAttendanceRecords: attendanceRecords.length,
      dailyAttendance,
    });
  } catch (error) {
    console.error(
      "Get Monthly Daily Attendance Percentage Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Failed to fetch monthly daily attendance percentage.",
    });
  }
};

// =====================================================
// GET TODAY'S DEPARTMENT-WISE ATTENDANCE PERCENTAGE
// HR / HEAD RECRUITER / SUPER ADMIN ONLY
// =====================================================

export const getTodayDepartmentAttendancePercentage = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Valid company information is required.",
      });
    }

    // Check viewer permission
    const viewer = await getAttendanceViewer(req, companyId);

    if (!viewer.success) {
      return res.status(viewer.status).json({
        success: false,
        message: viewer.message,
      });
    }

    if (!viewer.isCompanyWide) {
      return res.status(403).json({
        success: false,
        message:
          "Only HR, Head Recruiter or Super Admin can view this report.",
      });
    }

    // Today's date in India timezone
    const today = getTodayDate();

    // Get all active employees
    const employees = await Employee.find({
      companyId,
      status: "active",
    })
      .select("_id name empId departmentId")
      .lean();

    // Get all active departments
    const departments = await Department.find({
      companyId,
      status: "active",
    })
      .select("_id departmentName")
      .sort({ departmentName: 1 })
      .lean();

    const employeeIds = employees.map((employee) => employee._id);

    // Get today's checked-in attendance
    const attendanceRecords = await Attendance.find({
      companyId,
      attendanceDate: today,
      employeeId: {
        $in: employeeIds,
      },
      checkIn: {
        $ne: null,
        $exists: true,
      },
    })
      .select("employeeId checkIn")
      .lean();

    // Convert check-in time to IST minutes
    const getISTMinutes = (date) => {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(date));

      const hour = Number(
        parts.find((p) => p.type === "hour")?.value
      );

      const minute = Number(
        parts.find((p) => p.type === "minute")?.value
      );

      return hour * 60 + minute;
    };

    // Late cutoff: After 10:15 AM IST
    const lateCutoffMinutes = 10 * 60 + 15;

    // Unique employee IDs who checked in
    const presentEmployeeIds = new Set(
      attendanceRecords.map((record) =>
        String(record.employeeId)
      )
    );

    // Map employees by ID
    const employeeMap = new Map(
      employees.map((employee) => [
        String(employee._id),
        employee,
      ])
    );

    // Map attendance by employee ID
    const attendanceMap = new Map();

    attendanceRecords.forEach((record) => {
      const employeeId = String(record.employeeId);

      // Keep the earliest check-in if duplicate records exist
      const existing = attendanceMap.get(employeeId);

      if (
        !existing ||
        new Date(record.checkIn) < new Date(existing.checkIn)
      ) {
        attendanceMap.set(employeeId, record);
      }
    });

    // Employee details for everyone who checked in
    const checkedInEmployees = Array.from(
      presentEmployeeIds
    )
      .map((employeeId) => {
        const employee = employeeMap.get(employeeId);
        const attendance = attendanceMap.get(employeeId);

        if (!employee || !attendance) return null;

        return {
          _id: employee._id,
          name: employee.name || "Unknown Employee",
          empId: employee.empId || "",
          departmentId: employee.departmentId || null,
          checkIn: attendance.checkIn,
        };
      })
      .filter(Boolean);

    // Employees who checked in AFTER 10:30 AM
    const lateEmployees = checkedInEmployees.filter(
      (employee) => {
        return (
          getISTMinutes(employee.checkIn) >
          lateCutoffMinutes
        );
      }
    );

    // Initialize every active department
    const departmentMap = new Map();

    departments.forEach((department) => {
      departmentMap.set(String(department._id), {
        departmentId: department._id,
        departmentName: department.departmentName,
        totalEmployees: 0,
        presentEmployees: 0,
      });
    });

    // Group employees department-wise
    let noDepartmentTotal = 0;
    let noDepartmentPresent = 0;

    employees.forEach((employee) => {
      const departmentId = employee.departmentId
        ? String(employee.departmentId)
        : null;

      if (
        !departmentId ||
        !departmentMap.has(departmentId)
      ) {
        noDepartmentTotal += 1;

        if (presentEmployeeIds.has(String(employee._id))) {
          noDepartmentPresent += 1;
        }

        return;
      }

      const department = departmentMap.get(departmentId);

      department.totalEmployees += 1;

      if (presentEmployeeIds.has(String(employee._id))) {
        department.presentEmployees += 1;
      }
    });

    // Calculate department-wise percentages
    const departmentRecords = Array.from(
      departmentMap.values()
    ).map((department) => {
      const absentEmployees =
        department.totalEmployees -
        department.presentEmployees;

      const attendancePercentage =
        department.totalEmployees > 0
          ? Number(
              (
                (department.presentEmployees /
                  department.totalEmployees) *
                100
              ).toFixed(2)
            )
          : 0;

      return {
        ...department,
        absentEmployees,
        attendancePercentage,
        displayValue: `${attendancePercentage}%`,
      };
    });

    // Add employees without an active assigned department
    if (noDepartmentTotal > 0) {
      const attendancePercentage = Number(
        (
          (noDepartmentPresent / noDepartmentTotal) *
          100
        ).toFixed(2)
      );

      departmentRecords.push({
        departmentId: null,
        departmentName: "No Department",
        totalEmployees: noDepartmentTotal,
        presentEmployees: noDepartmentPresent,
        absentEmployees:
          noDepartmentTotal - noDepartmentPresent,
        attendancePercentage,
        displayValue: `${attendancePercentage}%`,
      });
    }

    // Overall summary
    const totalPresentEmployees = presentEmployeeIds.size;
    const totalLateEmployees = lateEmployees.length;

    return res.status(200).json({
      success: true,
      date: today,

      totalEmployees: employees.length,
      totalPresentEmployees,
      totalLateEmployees,
      totalAbsentEmployees:
        employees.length - totalPresentEmployees,

      // Employee details for frontend modals
      activeEmployees: employees.map((employee) => ({
        _id: employee._id,
        name: employee.name || "Unknown Employee",
        empId: employee.empId || "",
        departmentId: employee.departmentId || null,
      })),

      checkedInEmployees,
      lateEmployees,

      // Existing department report
      departments: departmentRecords,
    });
  } catch (error) {
    console.error(
      "Get Today Department Attendance Percentage Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Failed to fetch today's department attendance percentage.",
    });
  }
};