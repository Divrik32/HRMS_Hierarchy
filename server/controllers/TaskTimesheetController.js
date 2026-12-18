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
      return res.status(400).json({
        success: false,
        message: "Company or employee information is missing.",
      });
    }

    const taskAllocations = await TaskAllocation.find({
      companyId,
      assignedBy,
    })
      .populate("employeeId", "name")
      .populate("projectId", "projectName")
      .sort({ createdAt: -1 })
      .lean();

    const allocationIds = taskAllocations.map((task) => task._id);

    const timesheets = await Timesheet.find({
      companyId,
      taskAllocationId: { $in: allocationIds },
    })
      .select("taskAllocationId startTime endTime")
      .sort({ createdAt: 1 })
      .lean();

    const timesheetMap = new Map();

    for (const timesheet of timesheets) {
      const id = timesheet.taskAllocationId.toString();

      const existing = timesheetMap.get(id) || {
        startedAt: null,
        completedAt: null,
      };

      if (!existing.startedAt && timesheet.startTime) {
        existing.startedAt = timesheet.startTime;
      }

      if (timesheet.endTime) {
        existing.completedAt = timesheet.endTime;
      }

      timesheetMap.set(id, existing);
    }

    const allocationsWithTime = taskAllocations.map((task) => {
      const timestamps = timesheetMap.get(task._id.toString());

      return {
        ...task,
        startedAt: timestamps?.startedAt || null,
        completedAt: timestamps?.completedAt || null,
      };
    });

    return res.status(200).json({
      success: true,
      taskAllocations: allocationsWithTime,
    });

  } catch (error) {
    console.error("Get Task Allocations Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch task allocations.",
      error: error.message,
    });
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

    session = await mongoose.startSession();

    let updatedTask;
    let updatedTimesheets = 0;

    await session.withTransaction(async () => {
      // Find existing task
      const existingTask = await TaskAllocation.findOne({
        _id: taskAllocationId,
        companyId,
        assignedBy,
      }).session(session);

      if (!existingTask) {
        const error = new Error("Task allocation not found.");
        error.statusCode = 404;
        throw error;
      }

      // Check whether employee has changed
      const employeeChanged =
        employeeId !== undefined &&
        existingTask.employeeId.toString() !== employeeId.toString();

      // Prepare TaskAllocation updates
      const updates = {};

      if (employeeId !== undefined) updates.employeeId = employeeId;
      if (taskType !== undefined) updates.taskType = taskType;
      if (projectId !== undefined) updates.projectId = projectId;
      if (task !== undefined) updates.task = task;
      if (description !== undefined) updates.description = description;
      if (priority !== undefined) updates.priority = priority;
      if (dueDate !== undefined) updates.dueDate = dueDate;
      if (estimatedTime !== undefined) updates.estimatedTime = estimatedTime;
      if (slaOverride !== undefined) updates.slaOverride = slaOverride;
      if (taskStatus !== undefined) updates.taskStatus = taskStatus;

      // Validate due date
      if (updates.dueDate !== undefined) {
        const parsedDueDate = new Date(updates.dueDate);

        if (Number.isNaN(parsedDueDate.getTime())) {
          throw new Error("Invalid due date.");
        }

        updates.dueDate = parsedDueDate;
      }

      // Validate estimated time
      if (updates.estimatedTime !== undefined) {
        const value = Number(updates.estimatedTime);

        if (!Number.isFinite(value) || value < 0) {
          throw new Error("Estimated time must be zero or greater.");
        }

        updates.estimatedTime = value;
      }

      // Validate SLA
      if (updates.slaOverride !== undefined) {
        if (updates.slaOverride === "") {
          updates.slaOverride = null;
        } else if (updates.slaOverride !== null) {
          const value = Number(updates.slaOverride);

          if (!Number.isFinite(value) || value < 1) {
            throw new Error("SLA override must be at least 1 hour.");
          }

          updates.slaOverride = value;
        }
      }

      // On transfer, start the task as new
      if (employeeChanged) {
        updates.taskStatus = "To Do";
      }

      // Update TaskAllocation
      const taskAllocation = await TaskAllocation.findOneAndUpdate(
        {
          _id: taskAllocationId,
          companyId,
          assignedBy,
        },
        { $set: updates },
        {
          new: true,
          runValidators: true,
          session,
        }
      );

      // Sync common fields with Timesheet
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

      // Reset all task progress data only on employee transfer
      if (employeeChanged) {
        timesheetUpdates.taskStatus = "Not Started";
        timesheetUpdates.startTime = null;
        timesheetUpdates.endTime = null;
        timesheetUpdates.totalCompletionTime = null;
        timesheetUpdates.estimatedError = null;
        timesheetUpdates.idleTime = 0;
        timesheetUpdates.breakTime = null;
        timesheetUpdates.efficiency = null;
      }

      // Update linked Timesheets
      if (Object.keys(timesheetUpdates).length > 0) {
        const result = await Timesheet.updateMany(
          {
            taskAllocationId: taskAllocation._id,
            companyId,
          },
          { $set: timesheetUpdates },
          {
            session,
            runValidators: true,
          }
        );

        updatedTimesheets = result.modifiedCount;
      }

      // Update notifications
      if (taskAllocation.taskStatus === "Done") {
        await Notification.deleteMany(
          {
            taskAllocationId: taskAllocation._id,
            companyId,
          },
          { session }
        );
      } else {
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