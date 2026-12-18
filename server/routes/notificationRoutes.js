import express from "express";
import employeeAuth from "../middleware/employeeAuth.js";
import {
  acknowledgeNotification,
  getCompanyNotifications,
  getMyNotifications,
  markNotificationAsRead,
} from "../controllers/notificationController.js";

const router = express.Router();

router.get("/", employeeAuth, getMyNotifications);
router.patch("/:notificationId/read", employeeAuth, markNotificationAsRead);
router.patch("/:notificationId/acknowledge", employeeAuth, acknowledgeNotification);
router.get("/company", employeeAuth, getCompanyNotifications);

export default router;