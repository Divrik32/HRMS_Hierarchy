
import cron from "node-cron";
import Timesheet from "../models/TimesheetModel.js";
import Employee from "../models/Employee.js";
import Role from "../models/Role.js";

export const startTimesheetEscalationCron = () => {
  cron.schedule(
    "0 12 * * 1",
    async () => {
      console.log("Starting weekly timesheet escalation...");

      try {
        // All historical completed and pending timesheets.
        // No date filter: old pending timesheets are also included.
        const pendingTimesheets = await Timesheet.find({
          taskStatus: "Completed",
          approvalStatus: "Pending",
          isEscalated: { $ne: true },
        }).select("_id employeeId companyId");

        console.log(
          `Found ${pendingTimesheets.length} pending timesheets`
        );

        let escalatedCount = 0;
        let skippedCount = 0;

        for (const timesheet of pendingTimesheets) {
          try {
            // Find timesheet employee
            const employee = await Employee.findOne({
              _id: timesheet.employeeId,
              companyId: timesheet.companyId,
            }).select("roleId");

            if (!employee?.roleId) {
              skippedCount++;
              continue;
            }

            // Find employee's role
            const employeeRole = await Role.findOne({
              _id: employee.roleId,
              companyId: timesheet.companyId,
            }).select("parentRoleId");

            if (!employeeRole?.parentRoleId) {
              skippedCount++;
              continue;
            }

            // Find parent role
            const parentRole = await Role.findOne({
              _id: employeeRole.parentRoleId,
              companyId: timesheet.companyId,
            }).select("parentRoleId");

            if (!parentRole?.parentRoleId) {
              skippedCount++;
              continue;
            }

            // Grandparent role
            const grandparentRoleId = parentRole.parentRoleId;

            // Atomic update prevents duplicate escalation
            // and avoids escalating a timesheet already audited.
            const result = await Timesheet.updateOne(
              {
                _id: timesheet._id,
                companyId: timesheet.companyId,
                taskStatus: "Completed",
                approvalStatus: "Pending",
                isEscalated: { $ne: true },
              },
              {
                $set: {
                  isEscalated: true,
                  escalatedToRoleId: grandparentRoleId,
                  escalatedAt: new Date(),
                  escalationReason:
                    "Automatically escalated because the timesheet is still pending.",
                },
              }
            );

            if (result.modifiedCount > 0) {
              escalatedCount++;
            }
          } catch (error) {
            skippedCount++;
            console.error(
              `Escalation failed for timesheet ${timesheet._id}:`,
              error.message
            );
          }
        }

        console.log("Timesheet escalation completed:", {
          totalFound: pendingTimesheets.length,
          escalated: escalatedCount,
          skipped: skippedCount,
        });
      } catch (error) {
        console.error("Timesheet escalation cron failed:", error);
      }
    },
    {
      timezone: "Asia/Kolkata",
    }
  );

  console.log(
    "Weekly timesheet escalation cron scheduled: Every Monday at 12 PM IST"
  );
};
