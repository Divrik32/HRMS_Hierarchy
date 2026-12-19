import cron from "node-cron";
import { runTaskAutoEscalation } from "../controllers/TaskPriorityController.js";

export const startTaskAutoEscalationJob = () => {
  cron.schedule(
    "* * * * *",
    async () => {
      try {
        const result = await runTaskAutoEscalation();

        if (result.escalatedCount > 0) {
          console.log(
            `Auto-escalated ${result.escalatedCount} task(s).`
          );
        }

        if (!result.success) {
          console.error("Task Auto-Escalation Job failed:", result.message);
        }
      } catch (error) {
        console.error("Task Auto-Escalation Cron Error:", error);
      }
    },
    {
      timezone: "Asia/Kolkata",
    }
  );

  console.log("Task Auto-Escalation Job Started.");
};