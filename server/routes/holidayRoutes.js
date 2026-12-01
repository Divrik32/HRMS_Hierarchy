import express from "express";

import {
  createHolidays,
  getHolidays,
  getHolidayById,
  updateHoliday,
  deleteHoliday,
  deleteMultipleHolidays,
  getCompanyAllHolidays,
} from "../controllers/holidayController.js";
import employeeOrSuperAdminAuth from "../middleware/employeeOrSuperAdminAuth.js";
import superAdminCompanyAuth from "../middleware/superAdminCompanyAuth.js";
import employeeAuth from "../middleware/employeeAuth.js";


const router = express.Router();

// Employee: employee token দিয়ে নিজের company's holidays
router.get("/employee", employeeAuth, getHolidays);

// Super Admin: selected company token দিয়ে company's holidays
router.get("/company/:companyId", superAdminCompanyAuth, getHolidays);

router.get(
  "/:companyId/holiday/:holidayId",
  employeeOrSuperAdminAuth,
  getHolidayById
);

// Create Holiday
router.post("/:companyId", employeeOrSuperAdminAuth, createHolidays);

// Update Holiday
router.patch(
  "/:companyId/holiday/:holidayId",
  employeeOrSuperAdminAuth,
  updateHoliday
);

// Delete Multiple Holidays
router.delete("/:companyId", employeeOrSuperAdminAuth, deleteMultipleHolidays);

// Delete Single Holiday
router.delete(
  "/:companyId/holiday/:holidayId",
  employeeOrSuperAdminAuth,
  deleteHoliday
);

// Employee: All company holidays
router.get(
  "/employee/all",
  employeeAuth,
  getCompanyAllHolidays
);

// Super Admin: All company holidays
router.get(
  "/company/:companyId/all",
  superAdminCompanyAuth,
  getCompanyAllHolidays
);

export default router;