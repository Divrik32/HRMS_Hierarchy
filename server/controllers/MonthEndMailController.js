
import mongoose from "mongoose";
import nodemailer from "nodemailer";

import Employee from "../models/Employee.js";
import Company from "../models/Company.js";
import Attendance from "../models/Attendance.js";
import Holiday from "../models/Holiday.js";
import LeaveRequest from "../models/LeaveRequest.js";
import LeaveBalance from "../models/LeaveBalance.js";

const TIME_ZONE = "Asia/Kolkata";

const getISTDateKey = (date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const getISTMonthKey = (date) => getISTDateKey(date).slice(0, 7);

const getPreviousMonthRange = () => {
  const now = new Date();
  const todayKey = getISTDateKey(now);
  const [year, month] = todayKey.split("-").map(Number);

  const previousMonthDate = new Date(
    Date.UTC(year, month - 2, 1)
  );

  const currentMonthDate = new Date(
    Date.UTC(year, month - 1, 1)
  );

  return {
    startKey: getISTDateKey(previousMonthDate),
    endKey: getISTDateKey(currentMonthDate),
    monthKey: getISTMonthKey(previousMonthDate),
    monthName: previousMonthDate.toLocaleString("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
  };
};

const getDateKey = (date) => {
  if (!date) return null;

  return getISTDateKey(new Date(date));
};

const getDayValue = (dayType) =>
  dayType === "Half Day" ? 0.5 : 1;

const getTransporter = () =>
  nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });

const createEmailHTML = ({
  employeeName,
  companyName,
  monthName,
  totalEligibleDays,
  presentDays,
  absentDays,
  casualLeave,
  sickLeave,
  paidLeave,
  compensationOff,
  unpaidLeave,
}) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
</head>
<body style="font-family: Arial, sans-serif; color: #263238; line-height: 1.6;">
  <div style="max-width: 650px; margin: auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 8px;">

    <h2 style="color: #0e4a68;">Monthly Attendance & Leave Summary</h2>

    <p>Dear <strong>${employeeName}</strong>,</p>

    <p>
      Please review your attendance and leave summary for
      <strong>${monthName}</strong> before the monthly payroll is processed.
    </p>

    <p><strong>Company:</strong> ${companyName}</p>
    <p><strong>Month:</strong> ${monthName}</p>

    <h3 style="color: #0e4a68;">Attendance Record</h3>

    <table style="width: 100%; border-collapse: collapse;">
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Eligible Days (Sundays and all Holidays excluded)</td>
        <td style="padding: 9px; border: 1px solid #ddd;"><strong>${totalEligibleDays}</strong></td>
      </tr>
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Present Days</td>
        <td style="padding: 9px; border: 1px solid #ddd;">${presentDays}</td>
      </tr>
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Absent Days</td>
        <td style="padding: 9px; border: 1px solid #ddd;"><strong>${absentDays}</strong></td>
      </tr>
    </table>

    <h3 style="color: #0e4a68;">Leave Records</h3>

    <table style="width: 100%; border-collapse: collapse;">
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Casual Leave</td>
        <td style="padding: 9px; border: 1px solid #ddd;">${casualLeave}</td>
      </tr>
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Sick Leave</td>
        <td style="padding: 9px; border: 1px solid #ddd;">${sickLeave}</td>
      </tr>
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Paid Leave</td>
        <td style="padding: 9px; border: 1px solid #ddd;">${paidLeave}</td>
      </tr>
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Compensation Off</td>
        <td style="padding: 9px; border: 1px solid #ddd;">${compensationOff}</td>
      </tr>
      <tr>
        <td style="padding: 9px; border: 1px solid #ddd;">Unpaid Leave</td>
        <td style="padding: 9px; border: 1px solid #ddd;"><strong>${unpaidLeave}</strong></td>
      </tr>
    </table>

    <p style="margin-top: 22px;">
      Please review the above details and contact HR if you find any discrepancy.
      The unpaid leave figure shown above reflects the final monthly record used
      for payroll calculation.
    </p>

    <p>Regards,<br /><strong>${companyName} HR Team</strong></p>

  </div>
</body>
</html>
`;

const calculateLeaveBreakdown = (leaveRequests, monthKey) => {
  const result = {
    casualLeave: 0,
    sickLeave: 0,
    paidLeave: 0,
    compensationOff: 0,
  };

  for (const request of leaveRequests) {
    if (
      request.status !== "Approved" ||
      request.withdrawalStatus === "Accepted"
    ) {
      continue;
    }

    const dates = (request.leaveDates || [])
      .map((item) => ({
        dateKey: getDateKey(item.date),
        value: getDayValue(item.dayType),
      }))
      .filter((item) => item.dateKey)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    // Approval logic allocates unpaid leave from the last leave date backwards.
    let remainingUnpaid = Number(request.unpaidDays || 0);

    const unpaidByDate = new Map();

    for (const item of [...dates].reverse()) {
      if (remainingUnpaid <= 0) break;

      const unpaid = Math.min(item.value, remainingUnpaid);

      unpaidByDate.set(item.dateKey, unpaid);
      remainingUnpaid -= unpaid;
    }

    for (const item of dates) {
      if (!item.dateKey.startsWith(monthKey)) continue;

      const unpaid = unpaidByDate.get(item.dateKey) || 0;
      const paid = Math.max(0, item.value - unpaid);

      if (paid === 0) continue;

      switch (request.leaveType) {
        case "Casual Leave":
          result.casualLeave += paid;
          break;

        case "Sick Leave":
          result.sickLeave += paid;
          break;

        case "Paid Leave":
          result.paidLeave += paid;
          break;

        case "Comp-Off":
          result.compensationOff += paid;
          break;
      }
    }
  }

  return result;
};

const calculateEligibleDays = (startKey, endKey, holidays) => {
  const holidaySet = new Set(
    holidays.map((holiday) => getDateKey(holiday.date))
  );

  let total = 0;

  const [year, month, day] = startKey.split("-").map(Number);
  const [endYear, endMonth, endDay] = endKey.split("-").map(Number);

  const current = new Date(Date.UTC(year, month - 1, day));
  const end = new Date(Date.UTC(endYear, endMonth - 1, endDay));

  while (current < end) {
    const dateKey = current.toISOString().slice(0, 10);
    const dayOfWeek = current.getUTCDay();

    // Sunday and ALL holiday types are excluded.
    if (dayOfWeek !== 0 && !holidaySet.has(dateKey)) {
      total += 1;
    }

    current.setUTCDate(current.getUTCDate() + 1);
  }

  return total;
};

export const sendMonthEndAttendanceEmails = async () => {
  const {
    startKey,
    endKey,
    monthKey,
    monthName,
  } = getPreviousMonthRange();

  console.log(`[Month End Mail] Processing ${monthName}`);

  const startDate = new Date(`${startKey}T00:00:00.000+05:30`);
  const endDate = new Date(`${endKey}T00:00:00.000+05:30`);

  const employees = await Employee.find({
    status: "active",
    email: { $exists: true, $ne: "" },
  }).select("_id name email companyId");

  const transporter = getTransporter();

  let sent = 0;
  let failed = 0;

  for (const employee of employees) {
    try {
      const company = await Company.findOne({
        _id: employee.companyId,
        status: "active",
      }).select("companyName");

      if (!company) continue;

      const [
        attendanceRecords,
        holidays,
        leaveRequests,
        leaveBalance,
      ] = await Promise.all([
        Attendance.find({
          employeeId: employee._id,
          companyId: employee.companyId,
          attendanceDate: {
            $gte: startKey,
            $lt: endKey,
          },
          checkIn: { $ne: null },
        }).select("attendanceDate checkIn"),

        Holiday.find({
          companyId: employee.companyId,
          date: {
            $gte: startDate,
            $lt: endDate,
          },
        }).select("date holidayType"),

        LeaveRequest.find({
          employeeId: employee._id,
          companyId: employee.companyId,
          status: "Approved",
          withdrawalStatus: { $ne: "Accepted" },
          "leaveDates.date": {
            $gte: startDate,
            $lt: endDate,
          },
        }).select(
          "leaveType isUnpaidLeave unpaidDays leaveDates status withdrawalStatus"
        ),

        LeaveBalance.findOne({
          employeeId: employee._id,
          companyId: employee.companyId,
        }).select("unpaidLeavesByMonth"),
      ]);

      const totalEligibleDays = calculateEligibleDays(
        startKey,
        endKey,
        holidays
      );

      const presentDays = new Set(
        attendanceRecords
          .map((record) => record.attendanceDate)
          .filter((date) => date >= startKey && date < endKey)
      ).size;

      const leaveBreakdown = calculateLeaveBreakdown(
        leaveRequests,
        monthKey
      );

      // IMPORTANT:
      // Final unpaid leave must come from LeaveBalance,
      // because Super Admin can manually adjust this monthly figure.
      const unpaidMonthEntry =
        leaveBalance?.unpaidLeavesByMonth?.find(
          (item) => item.month === monthKey
        );

      const unpaidLeave = Number(unpaidMonthEntry?.days ?? 0);

      const totalPaidLeave =
        leaveBreakdown.casualLeave +
        leaveBreakdown.sickLeave +
        leaveBreakdown.paidLeave +
        leaveBreakdown.compensationOff;

const presentDateSet = new Set(
  attendanceRecords
    .filter((record) => record.checkIn)
    .map((record) => record.attendanceDate)
);

const leaveDateSet = new Set(
  leaveRequests.flatMap((request) =>
    request.leaveDates
      .filter((item) => item.date)
      .map((item) => getDateKey(item.date))
  )
);

let absentDays = 0;

const holidaySet = new Set(
  holidays.map((holiday) => getDateKey(holiday.date))
);

const current = new Date(`${startKey}T00:00:00.000Z`);
const end = new Date(`${endKey}T00:00:00.000Z`);

while (current < end) {
  const dateKey = current.toISOString().slice(0, 10);

  const isSunday = current.getUTCDay() === 0;
  const isHoliday = holidaySet.has(dateKey);
  const hasCheckIn = presentDateSet.has(dateKey);
  const hasLeave = leaveDateSet.has(dateKey);

  if (
    !isSunday &&
    !isHoliday &&
    !hasCheckIn &&
    !hasLeave
  ) {
    absentDays++;
  }

  current.setUTCDate(current.getUTCDate() + 1);
}

      const html = createEmailHTML({
        employeeName: employee.name,
        companyName: company.companyName,
        monthName,
        totalEligibleDays,
        presentDays,
        absentDays,
        ...leaveBreakdown,
        unpaidLeave,
      });

      await transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: employee.email,
        subject: `Monthly Attendance & Leave Summary - ${monthName}`,
        html,
      });

      sent++;

      console.log(
        `[Month End Mail] Sent to ${employee.email} (${employee.name})`
      );
    } catch (error) {
      failed++;

      console.error(
        `[Month End Mail] Failed for ${employee.email}:`,
        error
      );
    }
  }

  console.log(
    `[Month End Mail] Completed. Sent: ${sent}, Failed: ${failed}`
  );

  return { sent, failed, monthKey };
};

// Optional API controller for manual testing.
export const triggerMonthEndAttendanceEmails = async (req, res) => {
  try {
    const result = await sendMonthEndAttendanceEmails();

    return res.status(200).json({
      success: true,
      message: "Month-end attendance emails processed",
      ...result,
    });
  } catch (error) {
    console.error("[Month End Mail] Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to process month-end attendance emails",
      error: error.message,
    });
  }
};
