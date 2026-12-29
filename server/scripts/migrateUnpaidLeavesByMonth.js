import mongoose from "mongoose";
import dotenv from "dotenv";

import LeaveRequest from "../models/LeaveRequest.js";
import LeaveBalance from "../models/LeaveBalance.js";

dotenv.config();

// Date অনুযায়ী Kolkata/IST-এর YYYY-MM বের করবে
const getMonthKey = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(date));

  const year = parts.find((p) => p.type === "year").value;
  const month = parts.find((p) => p.type === "month").value;

  return `${year}-${month}`;
};

const migrateUnpaidLeaves = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    console.log("Connected to MongoDB");

    const requests = await LeaveRequest.find({
      status: "Approved",
      unpaidDays: { $gt: 0 },
    })
      .select("companyId employeeId leaveDates unpaidDays")
      .lean();

    console.log(`Found ${requests.length} approved unpaid requests`);

    // employee + company অনুযায়ী monthly aggregation
    const employeeMonthlyData = new Map();

    for (const request of requests) {
      const unpaidDays = Number(request.unpaidDays || 0);

      if (
        !request.companyId ||
        !request.employeeId ||
        !Array.isArray(request.leaveDates) ||
        request.leaveDates.length === 0
      ) {
        throw new Error(
          `Invalid leave request data: ${request._id}`
        );
      }

      // Date অনুযায়ী ascending sort
      const sortedDates = [...request.leaveDates].sort(
        (a, b) => new Date(a.date) - new Date(b.date)
      );

      let remainingUnpaid = unpaidDays;

      // শেষের তারিখ থেকে unpaid days allocate
      for (let i = sortedDates.length - 1; i >= 0; i--) {
        if (remainingUnpaid <= 0) break;

        const leaveDate = sortedDates[i];

        const capacity =
          leaveDate.dayType === "Half Day" ? 0.5 :
          leaveDate.dayType === "Full Day" ? 1 :
          0;

        if (!capacity || !leaveDate.date) {
          throw new Error(
            `Invalid leave date/dayType in request: ${request._id}`
          );
        }

        const unpaidForDate = Math.min(
          capacity,
          remainingUnpaid
        );

        const month = getMonthKey(leaveDate.date);

        const employeeKey =
          `${request.companyId}_${request.employeeId}`;

        if (!employeeMonthlyData.has(employeeKey)) {
          employeeMonthlyData.set(employeeKey, {
            companyId: request.companyId,
            employeeId: request.employeeId,
            months: new Map(),
          });
        }

        const employeeData =
          employeeMonthlyData.get(employeeKey);

        employeeData.months.set(
          month,
          Number(
            (
              (employeeData.months.get(month) || 0) +
              unpaidForDate
            ).toFixed(2)
          )
        );

        remainingUnpaid = Number(
          (remainingUnpaid - unpaidForDate).toFixed(2)
        );
      }

      // Request-এর unpaidDays পুরোপুরি allocate হয়েছে কি না
      if (remainingUnpaid > 0) {
        throw new Error(
          `Could not allocate ${remainingUnpaid} unpaid days for request ${request._id}`
        );
      }
    }

    const bulkOperations = [];

    for (const employeeData of employeeMonthlyData.values()) {
      const unpaidLeavesByMonth = Array.from(
        employeeData.months,
        ([month, days]) => ({
          month,
          days,
        })
      ).sort((a, b) => a.month.localeCompare(b.month));

      bulkOperations.push({
        updateOne: {
          filter: {
            companyId: employeeData.companyId,
            employeeId: employeeData.employeeId,
          },
          update: {
            $set: {
              unpaidLeavesByMonth,
            },
          },
          upsert: true,
        },
      });
    }

    if (bulkOperations.length > 0) {
      const result = await LeaveBalance.bulkWrite(
        bulkOperations
      );

      console.log("Migration completed");
      console.log({
        employeesProcessed: bulkOperations.length,
        matched: result.matchedCount,
        modified: result.modifiedCount,
        upserted: result.upsertedCount,
      });
    } else {
      console.log("No unpaid leave data found.");
    }
  } catch (error) {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

migrateUnpaidLeaves();
