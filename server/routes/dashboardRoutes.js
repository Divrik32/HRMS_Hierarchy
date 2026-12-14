import express from "express";
import {
  getDashboardPendingRequestCounts,
} from "../controllers/dashboardController.js";

import employeeAuth from "../middleware/employeeAuth.js";

const router = express.Router();

router.get(
  "/pending-request-counts",
  employeeAuth,
  getDashboardPendingRequestCounts
);

export default router;