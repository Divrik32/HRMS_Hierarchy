
import mongoose from "mongoose";
import Timesheet from "../models/TimesheetModel.js";

// =============================================
// CONFIGURATION
// =============================================

const COMPANY_ID = "6ad1b817bdb620f972d00c0f";

const PROJECT_IDS = [
  "6af1bce6cd07eff4a4e03556",
  "6ad866de2d718e944c96b945",
  "6ad8675e2d718e944c96b94c",
  "6af1181a1eddd9a7728e4188",
];

const SUPER_ADMIN_ID = "6ad1b04ff14eb1d1ac0049a8";

const EMPLOYEES = [
  {
    employeeId: "6ad89dad3202885af3ad8505",
    approverId: "6ad22c22912d6b8ebd083d86",
  },
  {
    employeeId: "6ad89d493202885af3ad8504",
    approverId: "6ad22c22912d6b8ebd083d86",
  },
  {
    employeeId: "6ad22c22912d6b8ebd083d86",
    approverId: "6aec1941430396e849397d45",
  },
  {
    employeeId: "6aec1941430396e849397d45",
    approverId: SUPER_ADMIN_ID,
  },
];

// 23 November - 28 November 2026
const WORKING_DATES = [
  "2026-11-23",
  "2026-11-24",
  "2026-11-25",
  "2026-11-26",
  "2026-11-27",
  "2026-11-28",
];

const DAILY_HOURS = [
  [8, 9, 7, 8, 9, 8],
  [9, 8, 8, 7, 9, 8],
  [7, 8, 9, 8, 8, 9],
  [8, 7, 9, 9, 8, 7],
];

// =============================================
// REJECTED TIMESHEETS
// =============================================

const REJECTED_RECORDS = [
  {
    employeeIndex: 0,
    dayIndex: 1,
    reason:
      "Please correct the estimated time and update the task details.",
  },
  {
    employeeIndex: 1,
    dayIndex: 3,
    reason:
      "The submitted work duration does not match the task description.",
  },
  {
    employeeIndex: 2,
    dayIndex: 2,
    reason:
      "Please provide a clearer explanation of the completed work.",
  },
];

// =============================================
// DATE HELPER
// =============================================

const getISTDate = (dateString, hour = 10, minute = 0) => {
  return new Date(
    `${dateString}T${String(hour).padStart(2, "0")}:${String(
      minute
    ).padStart(2, "0")}:00+05:30`
  );
};

// =============================================
// MAIN SEED FUNCTION
// =============================================

export const seedLastWeekTimesheets = async () => {
  try {
    const companyObjectId = new mongoose.Types.ObjectId(COMPANY_ID);

    const documents = [];

    for (
      let employeeIndex = 0;
      employeeIndex < EMPLOYEES.length;
      employeeIndex++
    ) {
      const employee = EMPLOYEES[employeeIndex];

      for (
        let dayIndex = 0;
        dayIndex < WORKING_DATES.length;
        dayIndex++
      ) {
        const date = WORKING_DATES[dayIndex];

        const hours = DAILY_HOURS[employeeIndex][dayIndex];
        const completionMinutes = hours * 60;

        // Rotate projects across employees and days
        const projectIndex =
          (employeeIndex + dayIndex) % PROJECT_IDS.length;

        const projectObjectId = new mongoose.Types.ObjectId(
          PROJECT_IDS[projectIndex]
        );

        const startTime = getISTDate(date, 10, 0);

        const endTime = new Date(
          startTime.getTime() +
            completionMinutes * 60 * 1000
        );

        const rejection = REJECTED_RECORDS.find(
          (item) =>
            item.employeeIndex === employeeIndex &&
            item.dayIndex === dayIndex
        );

        const shouldBePending =
          !rejection &&
          (employeeIndex + dayIndex) % 4 === 0;

        const approvalStatus = rejection
          ? "Rejected"
          : shouldBePending
            ? "Pending"
            : "Approved";

        const approverObjectId = new mongoose.Types.ObjectId(
          employee.approverId
        );

        const employeeObjectId = new mongoose.Types.ObjectId(
          employee.employeeId
        );

        const rejectedAt = new Date(
          endTime.getTime() + 60 * 60 * 1000
        );

        documents.push({
          companyId: companyObjectId,
          employeeId: employeeObjectId,

          clientTimesheetId:
            `seed-last-week-${employee.employeeId}-${date}`,

          taskType: "Learning",
          projectId: projectObjectId,
          task: "Learning",

          description:
            `Completed ${hours} hours of learning and practical training activities.`,

          date: getISTDate(date, 10, 0),

          estimatedTime: completionMinutes,
          totalCompletionTime: completionMinutes,
          idleTime: 0,
          estimatedError: 0,

          startTime,
          endTime,

          taskStatus: "Completed",
          breakTime: null,

          efficiency: 100,

          remarks: {
            delayFast: "",
            reason: "",
          },

          approvalStatus,

          auditedBy:
            approvalStatus === "Approved"
              ? approverObjectId
              : null,

          rejectionReason: rejection
            ? rejection.reason
            : "",

          rejectionHistory: rejection
            ? [
                {
                  reason: rejection.reason,
                  rejectedBy: approverObjectId,
                  rejectedAt,
                },
              ]
            : [],

          employeeResponseHistory: [],

          resubmissionCount: 0,

          rejectedBy: rejection
            ? approverObjectId
            : null,

          rejectedAt: rejection
            ? rejectedAt
            : null,
        });
      }
    }

    // =============================================
    // DUPLICATE PREVENTION
    // =============================================

    const clientTimesheetIds = documents.map(
      (item) => item.clientTimesheetId
    );

    const existingRecords = await Timesheet.find({
      companyId: companyObjectId,
      clientTimesheetId: {
        $in: clientTimesheetIds,
      },
    })
      .select("clientTimesheetId")
      .lean();

    const existingIds = new Set(
      existingRecords.map(
        (item) => item.clientTimesheetId
      )
    );

    const newDocuments = documents.filter(
      (item) => !existingIds.has(item.clientTimesheetId)
    );

    if (newDocuments.length === 0) {
      console.log(
        "Seed records already exist. Nothing inserted."
      );

      return {
        success: true,
        prepared: documents.length,
        alreadyExisting: existingIds.size,
        inserted: 0,
      };
    }

    await Timesheet.insertMany(newDocuments);

    // =============================================
    // RESULT
    // =============================================

    const counts = newDocuments.reduce((result, item) => {
      result[item.approvalStatus] =
        (result[item.approvalStatus] || 0) + 1;

      return result;
    }, {});

    const projectCounts = newDocuments.reduce((result, item) => {
      const projectId = item.projectId.toString();

      result[projectId] = (result[projectId] || 0) + 1;

      return result;
    }, {});

    console.log("------------------------------------");
    console.log("Timesheets seeded successfully.");
    console.log("Prepared:", documents.length);
    console.log("Already existing:", existingIds.size);
    console.log("Inserted:", newDocuments.length);
    console.log("Approval status:", counts);
    console.log("Project distribution:", projectCounts);
    console.log("------------------------------------");

    return {
      success: true,
      prepared: documents.length,
      alreadyExisting: existingIds.size,
      inserted: newDocuments.length,
      approvalStatus: counts,
      projectDistribution: projectCounts,
    };
  } catch (error) {
    console.error("Timesheet seed error:", error);
    throw error;
  }
};
