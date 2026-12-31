import cron from "node-cron";
import {
  sendMonthEndAttendanceEmails,
} from "../controllers/MonthEndMailController.js";

export const startMonthEndAttendanceMailJob = () => {
  cron.schedule(
    "0 0 1 * *",
    async () => {
      console.log(
        "[Month End Mail Cron] Started at:",
        new Date().toISOString()
      );

      try {
        const result = await sendMonthEndAttendanceEmails();

        console.log(
          "[Month End Mail Cron] Successfully completed:",
          result
        );
      } catch (error) {
        console.error(
          "[Month End Mail Cron] Failed:",
          error
        );
      }
    },
    {
      timezone: "Asia/Kolkata",
    }
  );

  console.log(
    "[Cron] Month-end attendance email job scheduled: 1st day, 12:00 AM IST"
  );
};
