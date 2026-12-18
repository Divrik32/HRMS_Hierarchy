import TaskAllocation from "../models/TaskAllocationModel.js";
import Timesheet from "../models/TimesheetModel.js";
import Notification from "../models/Notification.js";
import mongoose from "mongoose";

export const createTaskTimesheet = async (req, res) => {
  let taskAllocation;
  try {
    const { employeeId, taskType, projectId, task, description, priority, dueDate, estimatedTime, slaOverride, taskStatus } = req.body;
    const assignedBy = req.user.id;
    const companyId = req.user.companyId;
    if (!assignedBy) { return res.status(400).json({ success: false, message: "Assigned By Employee ID is required." })}
    taskAllocation = await TaskAllocation.create({ companyId, employeeId, assignedBy, taskType, projectId, task, description, priority, dueDate, estimatedTime, slaOverride, taskStatus });
    const timesheet = await Timesheet.create({ taskAllocationId: taskAllocation._id, companyId, employeeId, taskType, projectId, task, description, estimatedTime });
    return res.status(201).json({ success: true, message: "Task allocated and timesheet created successfully.", taskAllocation, timesheet });
  } catch (error) {
    if (taskAllocation) await TaskAllocation.findByIdAndDelete(taskAllocation._id);
    console.error("Create Task Timesheet Error:", error);
    return res.status(500).json({ success: false, message: "Failed to create task and timesheet.", error: error.message });
  }
};

export const getTaskAllocations = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    const assignedBy = req.user?.id;

    if (!companyId || !assignedBy) {
      return res.status(400).json({ success: false, message: "Company or employee information is missing." });
    }

    const taskAllocations = await TaskAllocation.find({ companyId, assignedBy })
      .populate("employeeId", "name")
      .populate("projectId", "projectName")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, taskAllocations });
  } catch (error) {
    console.error("Get Task Allocations Error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch task allocations.", error: error.message });
  }
};

export const updateTaskAllocation = async (req, res) => {
  let session;

  try {
    const companyId = req.user?.companyId;
    const assignedBy = req.user?.id;
    const { taskAllocationId } = req.params;

    if (!companyId || !assignedBy) {
      return res.status(400).json({
        success: false,
        message: "Company or employee information is missing.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(taskAllocationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid task allocation ID.",
      });
    }

    // Same fields and names as createTaskTimesheet
    const {
      employeeId,
      taskType,
      projectId,
      task,
      description,
      priority,
      dueDate,
      estimatedTime,
      slaOverride,
      taskStatus,
    } = req.body;

    const updates = {
      ...(employeeId !== undefined && { employeeId }),
      ...(taskType !== undefined && { taskType }),
      ...(projectId !== undefined && { projectId }),
      ...(task !== undefined && { task }),
      ...(description !== undefined && { description }),
      ...(priority !== undefined && { priority }),
      ...(dueDate !== undefined && { dueDate }),
      ...(estimatedTime !== undefined && { estimatedTime }),
      ...(slaOverride !== undefined && { slaOverride }),
      ...(taskStatus !== undefined && { taskStatus }),
    };

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No fields provided for update.",
      });
    }

    // Due date validation
    if (updates.dueDate !== undefined) {
      const parsedDueDate = new Date(updates.dueDate);

      if (Number.isNaN(parsedDueDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid due date.",
        });
      }

      updates.dueDate = parsedDueDate;
    }

    // Estimated time validation (0 is allowed)
    if (updates.estimatedTime !== undefined) {
      const value = Number(updates.estimatedTime);

      if (!Number.isFinite(value) || value < 0) {
        return res.status(400).json({
          success: false,
          message: "Estimated time must be zero or greater.",
        });
      }

      updates.estimatedTime = value;
    }

    // SLA validation
    if (updates.slaOverride !== undefined) {
      if (updates.slaOverride === "") {
        updates.slaOverride = null;
      } else if (updates.slaOverride !== null) {
        const value = Number(updates.slaOverride);

        if (!Number.isFinite(value) || value < 1) {
          return res.status(400).json({
            success: false,
            message: "SLA override must be at least 1 hour.",
          });
        }

        updates.slaOverride = value;
      }
    }

    session = await mongoose.startSession();

    let updatedTask;
    let updatedTimesheets = 0;

    await session.withTransaction(async () => {
      // Update TaskAllocation
      const taskAllocation = await TaskAllocation.findOneAndUpdate(
        {
          _id: taskAllocationId,
          companyId,
          assignedBy,
        },
        {
          $set: updates,
        },
        {
          new: true,
          runValidators: true,
          session,
        }
      );

      if (!taskAllocation) {
        const error = new Error("Task allocation not found.");
        error.statusCode = 404;
        throw error;
      }

      // Sync exactly the fields used when creating Timesheet
      const timesheetUpdates = {};

      const syncFields = [
        "employeeId",
        "taskType",
        "projectId",
        "task",
        "description",
        "estimatedTime",
      ];

      for (const field of syncFields) {
        if (updates[field] !== undefined) {
          timesheetUpdates[field] = taskAllocation[field];
        }
      }

      if (Object.keys(timesheetUpdates).length > 0) {
        const result = await Timesheet.updateMany(
          {
            taskAllocationId: taskAllocation._id,
            companyId,
          },
          {
            $set: timesheetUpdates,
          },
          {
            session,
            runValidators: true,
          }
        );

        updatedTimesheets = result.modifiedCount;
      }

      // Remove due notification when task is completed
      if (taskAllocation.taskStatus === "Done") {
        await Notification.deleteMany(
          {
            taskAllocationId: taskAllocation._id,
            companyId,
          },
          { session }
        );
      } else {
        // Update existing notification or create if missing
        await Notification.updateOne(
          {
            taskAllocationId: taskAllocation._id,
            companyId,
            type: "due",
          },
          {
            $set: {
              employeeId: taskAllocation.employeeId,
              dueDate: taskAllocation.dueDate,
              title: "Task Due",
              message: `Your allocated task "${taskAllocation.task}" is due now.`,
              isRead: false,
              readAt: null,
              isAcknowledged: false,
              acknowledgedAt: null,
            },
          },
          {
            session,
            upsert: true,
          }
        );
      }

      updatedTask = taskAllocation;
    });

    return res.status(200).json({
      success: true,
      message: "Task allocation and linked timesheet updated successfully.",
      taskAllocation: updatedTask,
      updatedTimesheets,
    });

  } catch (error) {
    console.error("Update Task Allocation Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to update task allocation.",
    });

  } finally {
    if (session) {
      await session.endSession();
    }
  }
};