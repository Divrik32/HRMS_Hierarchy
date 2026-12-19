import mongoose from "mongoose";
import TaskPriority from "../models/TaskPriorityModel.js";
import TaskAllocation from "../models/TaskAllocationModel.js";
import Timesheet from "../models/TimesheetModel.js";

const HOUR_MS = 60 * 60 * 1000;

const PRIORITIES = ["Critical", "High", "Medium", "Low"];

// Get companyId based on authenticated role
const getCompanyId = (req) => {
  if (req.user?.role === "employee") {
    return req.user.companyId;
  }

  if (req.user?.role === "superadmin") {
    return req.companyId;
  }

  return null;
};

// GET: Fetch escalation rules
export const getTaskPriority = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Valid company ID not found.",
      });
    }

    let taskPriority = await TaskPriority.findOne({ companyId })
      .populate("Critical.employeeId", "name empId")
      .populate("High.employeeId", "name empId")
      .populate("Medium.employeeId", "name empId")
      .populate("Low.employeeId", "name empId");

    if (!taskPriority) {
      taskPriority = new TaskPriority({ companyId });
      await taskPriority.save();

      taskPriority = await TaskPriority.findById(taskPriority._id)
        .populate("Critical.employeeId", "name empId")
        .populate("High.employeeId", "name empId")
        .populate("Medium.employeeId", "name empId")
        .populate("Low.employeeId", "name empId");
    }

    return res.status(200).json({
      success: true,
      taskPriority,
    });
  } catch (error) {
    console.error("Get Task Priority Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch task priority settings.",
    });
  }
};

// UPDATE: Update escalation rules
export const updateTaskPriority = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Valid company ID not found.",
      });
    }

    const updates = req.body;

    let taskPriority = await TaskPriority.findOne({ companyId });

    if (!taskPriority) {
      taskPriority = new TaskPriority({ companyId });
    }

    for (const priority of PRIORITIES) {
      if (!updates[priority]) continue;

      const { Time, employeeId } = updates[priority];

      if (Time !== undefined) {
        if (
          typeof Time !== "number" ||
          !Number.isFinite(Time) ||
          Time < 0
        ) {
          return res.status(400).json({
            success: false,
            message: `Invalid Time for ${priority}.`,
          });
        }

        taskPriority[priority].Time = Time;
      }

      if (employeeId !== undefined) {
        if (
          employeeId !== null &&
          !mongoose.Types.ObjectId.isValid(employeeId)
        ) {
          return res.status(400).json({
            success: false,
            message: `Invalid employeeId for ${priority}.`,
          });
        }

        taskPriority[priority].employeeId = employeeId;
      }
    }

    await taskPriority.save();

    taskPriority = await TaskPriority.findById(taskPriority._id)
      .populate("Critical.employeeId", "name empId")
      .populate("High.employeeId", "name empId")
      .populate("Medium.employeeId", "name empId")
      .populate("Low.employeeId", "name empId");

    return res.status(200).json({
      success: true,
      message: "Task priority settings updated successfully.",
      taskPriority,
    });
  } catch (error) {
    console.error("Update Task Priority Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update task priority settings.",
    });
  }
};

export const runTaskAutoEscalation = async () => {
  let session;

  try {
    const now = new Date();

    const pendingTasks = await TaskAllocation.find({
      taskStatus: "To Do",
      slaOverride: { $ne: null, $exists: true },
    }).lean();

    if (!pendingTasks.length) {
      return { success: true, escalatedCount: 0 };
    }

    const companyIds = [
      ...new Set(pendingTasks.map((task) => task.companyId.toString())),
    ];

    const prioritySettings = await TaskPriority.find({
      companyId: { $in: companyIds },
    }).lean();

    const settingsMap = new Map(
      prioritySettings.map((item) => [
        item.companyId.toString(),
        item,
      ])
    );

    let escalatedCount = 0;
    const errors = [];

    for (const task of pendingTasks) {
      try {
        const settings = settingsMap.get(task.companyId.toString());
        const priorityConfig = settings?.[task.priority];

        if (!priorityConfig?.employeeId) continue;

        const slaHours = Number(task.slaOverride);
        const escalationHours = Number(priorityConfig.Time);

        if (
          !Number.isFinite(slaHours) ||
          slaHours < 1 ||
          !Number.isFinite(escalationHours) ||
          escalationHours < 0
        ) {
          continue;
        }

        const escalationAt = new Date(
          new Date(task.createdAt).getTime() +
            (slaHours + escalationHours) * HOUR_MS
        );

        if (now < escalationAt) continue;

        const targetEmployeeId = priorityConfig.employeeId;

        if (
          task.employeeId.toString() === targetEmployeeId.toString()
        ) {
          continue;
        }

        session = await mongoose.startSession();

        let wasEscalated = false;

        await session.withTransaction(async () => {
          const updatedTask = await TaskAllocation.findOneAndUpdate(
            {
              _id: task._id,
              companyId: task.companyId,
              employeeId: task.employeeId,
              taskStatus: "To Do",
              slaOverride: task.slaOverride,
            },
            {
              $set: {
                employeeId: targetEmployeeId,
              },
            },
            {
              new: true,
              runValidators: true,
              session,
            }
          );

          if (!updatedTask) return;

          await Timesheet.updateMany(
            {
              taskAllocationId: task._id,
              companyId: task.companyId,
            },
            {
              $set: {
                employeeId: targetEmployeeId,
                taskStatus: "Not Started",
                startTime: null,
                endTime: null,
                totalCompletionTime: null,
                estimatedError: null,
                idleTime: 0,
                breakTime: null,
                efficiency: null,
              },
            },
            {
              session,
              runValidators: true,
            }
          );

          wasEscalated = true;
        });

        if (wasEscalated) {
          escalatedCount++;

          console.log(
            `Task ${task._id} escalated | SLA: ${slaHours}h | Escalation: ${escalationHours}h`
          );
        }
      } catch (taskError) {
        console.error(`Task escalation failed: ${task._id}`, taskError);

        errors.push({
          taskId: task._id,
          message: taskError.message,
        });
      } finally {
        if (session) {
          await session.endSession();
          session = null;
        }
      }
    }

    return {
      success: true,
      escalatedCount,
      errors,
    };
  } catch (error) {
    console.error("Task Auto-Escalation Error:", error);

    return {
      success: false,
      escalatedCount: 0,
      message: error.message,
    };
  }
};