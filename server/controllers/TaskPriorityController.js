import mongoose from "mongoose";
import TaskPriority from "../models/TaskPriorityModel.js";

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
