import cron from "node-cron";
import CompletedTimesheetDraft from "../models/CompletedTimesheetDraft.js";
import Timesheet from "../models/TimesheetModel.js";
import Employee from "../models/Employee.js";
import Project from "../models/Project.js";

export const startCompletedTimesheetAutoSaveJob = () => {
  cron.schedule(
    "0 0 * * *",
    async () => {
      console.log(
        "Starting midnight completed timesheet auto-save..."
      );

      try {
        const pendingDrafts = await CompletedTimesheetDraft.find({}).lean();

        console.log(
          `Found ${pendingDrafts.length} completed drafts.`
        );

        for (const item of pendingDrafts) {
          try {
            const {
              companyId,
              employeeId,
              clientTimesheetId,
              draft,
            } = item;

            // Only completed tasks
            if (draft?.taskStatus !== "Completed") {
              continue;
            }

            // Employee verification
            const employee = await Employee.findOne({
              _id: employeeId,
              companyId,
            });

            if (!employee) {
              console.error(
                `Employee not found: ${employeeId}`
              );
              continue;
            }

            // Duplicate protection
            const existing = await Timesheet.findOne({
              companyId,
              employeeId,
              clientTimesheetId,
            });

            if (existing) {
              await CompletedTimesheetDraft.deleteOne({
                _id: item._id,
              });

              continue;
            }

            // Validate project
            const project = await Project.findOne({
              _id: draft.projectId,
              companyId,
            });

            if (!project) {
              console.error(
                `Project not found for draft: ${clientTimesheetId}`
              );
              continue;
            }

            const estimatedTime = Number(draft.estimatedTime);
            const idleTime = Number(draft.idleTime ?? 0);
            const totalCompletionTime = Number(
              draft.totalCompletionTime
            );

            const date = new Date(draft.date);
            const startTime = new Date(draft.startTime);
            const endTime = new Date(draft.endTime);

            if (
              !draft.description?.trim() ||
              !draft.task ||
              !draft.taskType ||
              !Number.isFinite(estimatedTime) ||
              estimatedTime <= 0 ||
              !Number.isFinite(idleTime) ||
              idleTime < 0 ||
              !Number.isFinite(totalCompletionTime) ||
              totalCompletionTime < 0 ||
              Number.isNaN(date.getTime()) ||
              Number.isNaN(startTime.getTime()) ||
              Number.isNaN(endTime.getTime()) ||
              endTime < startTime
            ) {
              console.error(
                `Invalid draft data: ${clientTimesheetId}`
              );
              continue;
            }

            // Save to main Timesheet collection
            await Timesheet.create({
              companyId,
              employeeId,
              clientTimesheetId,

              taskType: draft.taskType,
              projectId: project._id,
              task: draft.task,
              description: draft.description.trim(),

              date,
              estimatedTime,
              totalCompletionTime,
              idleTime,

              estimatedError:
                draft.estimatedError == null
                  ? null
                  : Number(draft.estimatedError),

              startTime,
              endTime,
              breakTime: draft.breakTime || null,

              efficiency:
                draft.efficiency == null
                  ? null
                  : Number(draft.efficiency),

              taskStatus: "Completed",
              approvalStatus: "Pending",
            });

            // Delete only after successful main save
            await CompletedTimesheetDraft.deleteOne({
              _id: item._id,
            });

            console.log(
              `Auto-saved timesheet: ${clientTimesheetId}`
            );
          } catch (error) {
            // Failed drafts remain in temporary collection
            // for the next scheduled retry.
            if (error.code === 11000) {
              const existing = await Timesheet.findOne({
                companyId: item.companyId,
                employeeId: item.employeeId,
                clientTimesheetId: item.clientTimesheetId,
              });

              if (existing) {
                await CompletedTimesheetDraft.deleteOne({
                  _id: item._id,
                });

                continue;
              }
            }

            console.error(
              `Auto-save failed: ${item.clientTimesheetId}`,
              error.message
            );
          }
        }

        console.log(
          "Midnight timesheet auto-save finished."
        );
      } catch (error) {
        console.error(
          "Completed Timesheet Cron Error:",
          error
        );
      }
    },
    {
      timezone: "Asia/Kolkata",
    }
  );

  console.log(
    "Completed Timesheet Auto-Save Cron Scheduled: 12:00 AM IST"
  );
};