import express from "express";
import { addEmployeeCompOffNew, getCompanyCompOffLedgers } from "../controllers/compOffControllerNew.js";
import employeeAuth from "../middleware/employeeAuth.js";

const router = express.Router();

// HR adds approved Comp-Off tickets to employee Leave Balance
router.post("/employee/add", employeeAuth, addEmployeeCompOffNew);

// HR views all employees' Comp-Off Ledgers
router.get("/company/ledgers", employeeAuth, getCompanyCompOffLedgers);

export default router;