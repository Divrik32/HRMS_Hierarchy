import express from "express";
import employeeAuth from "../middleware/employeeAuth.js";
import {
  createTaskTimesheet,
  getTaskAllocations,
  updateTaskAllocation,
} from "../controllers/TaskTimesheetController.js";

const router = express.Router();

router.post("/", employeeAuth, createTaskTimesheet);
router.get("/", employeeAuth, getTaskAllocations);
router.patch("/:taskAllocationId", employeeAuth, updateTaskAllocation);

export default router;