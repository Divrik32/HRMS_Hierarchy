import express from "express";
import {
  getTaskPriority,
  updateTaskPriority,
} from "../controllers/TaskPriorityController.js";
import employeeAuth from "../middleware/employeeAuth.js";
import superAdminCompanyAuth from "../middleware/superAdminCompanyAuth.js";

const router = express.Router();

router.get("/", employeeAuth, getTaskPriority);
router.put("/", employeeAuth, updateTaskPriority);

// Super Admin Routes
router.get("/superadmin", superAdminCompanyAuth, getTaskPriority);
router.put("/superadmin", superAdminCompanyAuth, updateTaskPriority);

export default router;