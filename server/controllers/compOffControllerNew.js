import mongoose from "mongoose";
import Timesheet from "../models/TimesheetModel.js";
import CompOffLedger from "../models/CompOffLedger.js";
import LeaveBalance from "../models/LeaveBalance.js";
import Employee from "../models/Employee.js";
import Holiday from "../models/Holiday.js";

const MINUTES_PER_COMPOFF = 480;
const TIMEZONE = "Asia/Kolkata";

let changeStream = null;
let isStarted = false;
let processingQueue = Promise.resolve();

const enqueue = (task) => {
  processingQueue = processingQueue
    .then(task)
    .catch((error) => {
      console.error("Comp-Off Processing Error:", error);
    });

  return processingQueue;
};

// =====================================================
// GET DAILY APPROVED EXTRA WORK
// =====================================================


const getDailyExtraWork = async (companyId, employeeId, date) => {
  const start = new Date(`${date}T00:00:00+05:30`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  // Get total approved working minutes
  const result = await Timesheet.aggregate([
    {
      $match: {
        companyId: new mongoose.Types.ObjectId(companyId),
        employeeId: new mongoose.Types.ObjectId(employeeId),
        approvalStatus: "Approved",
        date: {
          $gte: start,
          $lt: end,
        },
        totalCompletionTime: { $gt: 0 },
      },
    },
    {
      $group: {
        _id: null,
        totalWorkingMinutes: {
          $sum: "$totalCompletionTime",
        },
      },
    },
  ]);

  const totalWorkingMinutes =
    result[0]?.totalWorkingMinutes || 0;

  // Check whether the date is Sunday
  const [year, month, day] = date.split("-").map(Number);

  const isSunday =
    new Date(Date.UTC(year, month - 1, day)).getUTCDay() === 0;

  // Check whether the date is a company holiday
  const isHoliday = await Holiday.exists({
    companyId: new mongoose.Types.ObjectId(companyId),
    date: {
      $gte: start,
      $lt: end,
    },
  });

  // Sunday or Holiday: count all approved working minutes
  if (isSunday || isHoliday) {
    return totalWorkingMinutes;
  }

  // Normal working day: count only minutes above 8 hours
  return Math.max(
    totalWorkingMinutes - MINUTES_PER_COMPOFF,
    0
  );
};


// =====================================================
// UPDATE EMPLOYEE COMP-OFF LEDGER FOR ONE DATE
// =====================================================

const processEmployeeDate = async (
  companyId,
  employeeId,
  date
) => {
  const extraMinutes = await getDailyExtraWork(
    companyId,
    employeeId,
    date
  );

  let ledger = await CompOffLedger.findOne({
    companyId,
    employeeId,
  });

  if (!ledger) {
    ledger = new CompOffLedger({
      companyId,
      employeeId,
      dates: [],
      compOffTickets: {
        pending: 0,
        remainingExtraTime: 0,
      },
    });
  }

  const existingDateIndex = ledger.dates.findIndex(
    (item) => item.date === date
  );

  const previousExtraMinutes =
    existingDateIndex >= 0
      ? ledger.dates[existingDateIndex].extraMinutes
      : 0;

  // No change in this date's extra work
  if (previousExtraMinutes === extraMinutes) {
    return;
  }

  // No extra work for this date
  if (extraMinutes === 0) {
    if (existingDateIndex >= 0) {
      console.warn(
        `Approved extra work removed for ${employeeId} on ${date}. Manual ledger reconciliation required.`
      );
    }
    return;
  }

  // Only add newly increased extra minutes.
  // Never recreate already generated tickets.
  const additionalMinutes =
    extraMinutes - previousExtraMinutes;

  if (additionalMinutes < 0) {
    console.warn(
      `Extra work decreased for ${employeeId} on ${date}. Manual ledger reconciliation required.`
    );
    return;
  }

  if (existingDateIndex >= 0) {
    ledger.dates[existingDateIndex].extraMinutes =
      extraMinutes;
  } else {
    ledger.dates.push({
      date,
      extraMinutes,
    });
  }

  const previousRemaining =
    ledger.compOffTickets.remainingExtraTime || 0;

  const totalMinutes =
    previousRemaining + additionalMinutes;

  const newTickets = Math.floor(
    totalMinutes / MINUTES_PER_COMPOFF
  );

  ledger.compOffTickets.pending += newTickets;

  ledger.compOffTickets.remainingExtraTime =
    totalMinutes % MINUTES_PER_COMPOFF;

  await ledger.save();

  console.log("Comp-Off Ledger Updated:", {
    employeeId: employeeId.toString(),
    date,
    additionalMinutes,
    newTickets,
    remainingExtraTime:
      ledger.compOffTickets.remainingExtraTime,
  });
};

// =====================================================
// PROCESS ONE TIMESHEET CHANGE
// =====================================================

const processTimesheetChange = async (timesheet) => {
  if (!timesheet) return;

  const { companyId, employeeId, date } = timesheet;

  if (!companyId || !employeeId || !date) return;

  const dateString = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(date));

  await processEmployeeDate(
    companyId,
    employeeId,
    dateString
  );
};

// =====================================================
// INITIAL SYNC
// PROCESS OLD APPROVED TIMESHEETS
// =====================================================

export const processExistingApprovedTimesheets = async () => {
  console.log("Comp-Off Initial Sync Started...");

  const approvedDates = await Timesheet.aggregate([
    {
      $match: {
        approvalStatus: "Approved",
        companyId: { $exists: true, $ne: null },
        employeeId: { $exists: true, $ne: null },
        date: { $exists: true, $ne: null },
        totalCompletionTime: { $gt: 0 },
      },
    },
    {
      $group: {
        _id: {
          companyId: "$companyId",
          employeeId: "$employeeId",
          date: {
            $dateToString: {
              format: "%Y-%m-%d",
              date: "$date",
              timezone: TIMEZONE,
            },
          },
        },
      },
    },
  ]);

  for (const item of approvedDates) {
    await processEmployeeDate(
      item._id.companyId,
      item._id.employeeId,
      item._id.date
    );
  }

  console.log(
    `Comp-Off Initial Sync Completed. Dates Processed: ${approvedDates.length}`
  );
};

// =====================================================
// START MONGODB CHANGE STREAM
// =====================================================

export const startCompOffAutomation = async () => {
  if (isStarted) return;

  if (mongoose.connection.readyState !== 1) {
    console.error(
      "Comp-Off Automation: MongoDB is not connected."
    );
    return;
  }

  isStarted = true;

  try {
    // Watch Timesheet collection changes
    changeStream = Timesheet.watch(
      [],
      {
        fullDocument: "updateLookup",
      }
    );

    changeStream.on("change", (change) => {
      enqueue(async () => {
        if (
          !["insert", "update", "replace"].includes(
            change.operationType
          )
        ) {
          return;
        }

        const timesheet = change.fullDocument;

        if (
          !timesheet ||
          timesheet.approvalStatus !== "Approved"
        ) {
          return;
        }

        await processTimesheetChange(timesheet);
      });
    });

    changeStream.on("error", (error) => {
      console.error(
        "Comp-Off Change Stream Error:",
        error
      );

      isStarted = false;
    });

    // Process existing Approved Timesheets once
    await enqueue(processExistingApprovedTimesheets);

    console.log(
      "Comp-Off Automation Started Successfully."
    );
  } catch (error) {
    isStarted = false;

    console.error(
      "Failed to Start Comp-Off Automation:",
      error
    );
  }
};

// =====================================================
// STOP CHANGE STREAM
// =====================================================

export const stopCompOffAutomation = async () => {
  if (changeStream) {
    await changeStream.close();
    changeStream = null;
  }

  isStarted = false;
};

// =====================================================
// HR ADD APPROVED COMP-OFF TO EMPLOYEE LEAVE BALANCE
// =====================================================

export const addEmployeeCompOffNew = async (req, res) => {
  const companyId = req.user.companyId;
  const { employeeId, tickets } = req.body;

  if (!mongoose.Types.ObjectId.isValid(employeeId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid employeeId.",
    });
  }

  if (
    !Number.isInteger(tickets) ||
    tickets <= 0
  ) {
    return res.status(400).json({
      success: false,
      message: "Please provide a valid number of Comp-Off tickets.",
    });
  }

  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const ledger = await CompOffLedger.findOne({
      companyId,
      employeeId,
    }).session(session);

    if (!ledger) {
      await session.abortTransaction();

      return res.status(404).json({
        success: false,
        message: "Comp-Off Ledger not found for this employee.",
      });
    }

    const pendingTickets =
      ledger.compOffTickets.pending || 0;

    if (tickets > pendingTickets) {
      await session.abortTransaction();

      return res.status(400).json({
        success: false,
        message: `Only ${pendingTickets} pending Comp-Off ticket(s) available.`,
      });
    }

    let leaveBalance = await LeaveBalance.findOne({
      companyId,
      employeeId,
    }).session(session);

    if (!leaveBalance) {
      leaveBalance = new LeaveBalance({
        companyId,
        employeeId,
      });
    }

    // Add Comp-Off to Leave Balance
    leaveBalance.compOff += tickets;

    // Reduce pending tickets from Ledger
    ledger.compOffTickets.pending -= tickets;

    await leaveBalance.save({ session });
    await ledger.save({ session });

    await session.commitTransaction();

    return res.status(200).json({
      success: true,
      message: `${tickets} Comp-Off ticket(s) successfully added to employee leave balance.`,
      data: {
        employeeId,
        approvedTickets: tickets,
        remainingPendingTickets:
          ledger.compOffTickets.pending,
        compOffBalance: leaveBalance.compOff,
      },
    });

  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    console.error("Add Comp-Off Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to add Comp-Off to employee leave balance.",
      error: error.message,
    });

  } finally {
    await session.endSession();
  }
};

// =====================================================
// GET ALL EMPLOYEES' COMP-OFF LEDGERS OF LOGGED-IN COMPANY
// =====================================================

export const getCompanyCompOffLedgers = async (req, res) => {
  try {
    const companyId = req.user.companyId;

    const ledgers = await CompOffLedger.find({ companyId })
      .populate("employeeId", "name email empId")
      .sort({ updatedAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: ledgers.length,
      data: ledgers,
    });
  } catch (error) {
    console.error("Get Company Comp-Off Ledgers Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch Comp-Off ledgers.",
      error: error.message,
    });
  }
};