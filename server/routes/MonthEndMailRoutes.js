
import express from "express";
import {
  triggerMonthEndAttendanceEmails,
} from "../controllers/MonthEndMailController.js";

const router = express.Router();

const verifyMonthEndMailSecret = (req, res, next) => {
  const secret = process.env.MONTH_END_MAIL_SECRET;

  if (
    !secret ||
    req.headers["x-month-end-mail-secret"] !== secret
  ) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
  }

  next();
};

router.post(
  "/send",
  verifyMonthEndMailSecret,
  triggerMonthEndAttendanceEmails
);

export default router;