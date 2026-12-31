import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  LogIn,
  LogOut,
  RefreshCw,
  Users,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
  UserRound,
  X,
  Download,
  Clock,
  CalendarCheck,
  CalendarX,
} from "lucide-react";
import { toast } from "react-toastify";
import api from "../../api/axios";

// =========================================
// DATE & TIME HELPERS
// =========================================

const getTodayDate = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

// Monday of the current week (IST). Week = Monday to Sunday.
const getCurrentWeekMonday = () => {
  const date = new Date(`${getTodayDate()}T00:00:00Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
};

const formatTime = (date) => {
  if (!date) return "—";
  return new Date(date)
    .toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    .toUpperCase();
};

const formatDate = (date) => {
  if (!date) return "—";
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const getAttendanceDateKey = (date) => {
  if (!date) return "";
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  return new Date(date).toISOString().slice(0, 10);
};

const getDateKeysBetween = (startDate, endDate) => {
  if (!startDate || !endDate || startDate > endDate) return [];
  const dates = [];
  const current = new Date(`${startDate}T00:00:00Z`);
  const last = new Date(`${endDate}T00:00:00Z`);
  while (current <= last) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
};

const isSunday = (dateKey) =>
  new Date(`${dateKey}T00:00:00Z`).getUTCDay() === 0;

const getDuration = (checkIn, checkOut) => {
  if (!checkIn || !checkOut) return "—";
  const diff = new Date(checkOut) - new Date(checkIn);
  if (!Number.isFinite(diff) || diff < 0) return "—";
  const totalMinutes = Math.floor(diff / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} hr ${String(minutes).padStart(2, "0")} min`;
};

const getEmployeeMongoId = (employee) => {
  if (!employee) return "";
  if (typeof employee === "string") return employee;
  return employee._id || employee.id || "";
};

const getStatusClasses = (status) => {
  switch (status) {
    case "Checked Out":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "Checked In":
      return "bg-blue-50 text-blue-700 ring-blue-200";
    case "Sunday":
      return "bg-rose-50 text-rose-700 ring-rose-200";
    case "Company Holiday":
      return "bg-amber-50 text-amber-700 ring-amber-200";
    default:
      return "bg-slate-100 text-slate-600 ring-slate-200";
  }
};

const getStatusDotClasses = (status) => {
  if (status === "Checked Out") return "bg-emerald-500";
  if (status === "Checked In") return "bg-blue-500";
  if (status === "Sunday") return "bg-rose-500";
  if (status === "Company Holiday") return "bg-amber-500";
  return "bg-slate-400";
};

const getDisplayStatus = (attendance) => {
  if (!attendance) return "Not Checked In";
  if (attendance.checkOut) return "Checked Out";
  if (attendance.checkIn) return "Checked In";
  return "Not Checked In";
};

// =========================================
// MY APPROVED LEAVE HELPERS
// =========================================

const roundHalf = (value) => Math.round(Number(value || 0) * 100) / 100;

const buildMyLeaveMap = (requests) => {
  const map = {};

  (requests || []).forEach((request) => {
    if (request?.status !== "Approved") return;

    const dates = (request.leaveDates || [])
      .filter((item) => item?.date)
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    const isUnpaidOnly =
      !request.leaveType ||
      request.leaveType === "Unpaid Leave" ||
      request.isUnpaidLeave === true;

    // If neither split value exists, a paid-type leave is fully paid
    const hasSplit =
      Number(request.leaveDays) > 0 || Number(request.unpaidDays) > 0;

    let remainingPaid = 0;
    if (!isUnpaidOnly) {
      remainingPaid = hasSplit ? roundHalf(request.leaveDays) : Infinity;
    }

    dates.forEach((item) => {
      const dateKey = getAttendanceDateKey(item.date);
      if (!dateKey) return;

      const dayType = item.dayType === "Half Day" ? "Half Day" : "Full Day";
      const dayValue = dayType === "Half Day" ? 0.5 : 1;
      const paidDays = Math.min(dayValue, remainingPaid);
      remainingPaid = roundHalf(remainingPaid - paidDays);

      // Two half-day leaves on the same date add up to a full day
      const previous = map[dateKey];

      map[dateKey] = {
        dayType: previous ? "Full Day" : dayType,
        leaveType: isUnpaidOnly ? "Unpaid Leave" : request.leaveType,
        paidDays: roundHalf((previous?.paidDays || 0) + paidDays),
        unpaidDays: roundHalf(
          (previous?.unpaidDays || 0) + dayValue - paidDays
        ),
      };
    });
  });

  return map;
};

const getLeaveLabel = (leave) => {
  if (!leave) return "";
  const { dayType, leaveType, paidDays, unpaidDays } = leave;
  if (unpaidDays === 0) return `${dayType} ${leaveType}`;
  if (paidDays === 0) return `${dayType} Unpaid Leave`;
  return `${dayType} ${leaveType} + Unpaid`;
};

// =========================================
// EXCEL EXPORT HELPERS
// =========================================

const escapeHTML = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const downloadExcelFile = (html, filename) => {
  const blob = new Blob(["\ufeff", html], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// =========================================
// SCROLL STYLES + DUAL SCROLL TABLE
// =========================================

const SCROLLBAR_CSS = `
.att-scroll { scrollbar-width: thin; scrollbar-color: #94a3b8 #f1f5f9; }
.att-scroll::-webkit-scrollbar { width: 12px; height: 12px; }
.att-scroll::-webkit-scrollbar-track { background: #f1f5f9; }
.att-scroll::-webkit-scrollbar-thumb { background: #94a3b8; border-radius: 999px; border: 3px solid #f1f5f9; }
.att-scroll::-webkit-scrollbar-thumb:hover { background: #64748b; }
.att-scroll-main::-webkit-scrollbar:horizontal { height: 0; display: none; }
.att-scroll-top { overflow-x: auto; overflow-y: hidden; }
`;

const DualScrollTable = ({ children, maxHeight = "68vh" }) => {
  const topRef = useRef(null);
  const mainRef = useRef(null);
  const contentRef = useRef(null);

  const [contentWidth, setContentWidth] = useState(0);
  const [scrollbarWidth, setScrollbarWidth] = useState(0);
  const [scrollbarHeight, setScrollbarHeight] = useState(0);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const content = contentRef.current;
    const main = mainRef.current;
    if (!content || !main) return undefined;

    const measure = () => {
      setContentWidth(content.offsetWidth);
      setScrollbarWidth(main.offsetWidth - main.clientWidth);
      setScrollbarHeight(main.offsetHeight - main.clientHeight);
      setOverflowing(content.offsetWidth > main.clientWidth + 1);
    };

    measure();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(main);
    return () => observer.disconnect();
  }, []);

  const handleTopScroll = () => {
    const top = topRef.current;
    const main = mainRef.current;
    if (top && main && main.scrollLeft !== top.scrollLeft) {
      main.scrollLeft = top.scrollLeft;
    }
  };

  const handleMainScroll = () => {
    const top = topRef.current;
    const main = mainRef.current;
    if (top && main && top.scrollLeft !== main.scrollLeft) {
      top.scrollLeft = main.scrollLeft;
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <style>{SCROLLBAR_CSS}</style>

      <div
        ref={topRef}
        onScroll={handleTopScroll}
        className="att-scroll att-scroll-top border-b border-slate-200 bg-slate-100"
        style={{
          marginRight: scrollbarWidth,
          display: overflowing ? "block" : "none",
        }}
        aria-hidden="true"
      >
        <div style={{ width: contentWidth, height: 1 }} />
      </div>

      <div className="overflow-hidden">
        <div
          ref={mainRef}
          onScroll={handleMainScroll}
          className="att-scroll att-scroll-main overflow-auto"
          style={{
            maxHeight: `calc(${maxHeight} + ${scrollbarHeight}px)`,
            marginBottom: -scrollbarHeight,
          }}
        >
          <div ref={contentRef} className="w-max min-w-full">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================
// SMALL UI COMPONENTS
// =========================================

const SUMMARY_TONES = {
  slate: {
    card: "border-slate-200 bg-slate-50",
    icon: "text-slate-600",
    label: "text-slate-500",
    value: "text-slate-800",
  },
  cyan: {
    card: "border-cyan-100 bg-cyan-50",
    icon: "text-cyan-600",
    label: "text-cyan-700",
    value: "text-cyan-700",
  },
  blue: {
    card: "border-blue-100 bg-blue-50",
    icon: "text-blue-600",
    label: "text-blue-700",
    value: "text-blue-700",
  },
  emerald: {
    card: "border-emerald-100 bg-emerald-50",
    icon: "text-emerald-600",
    label: "text-emerald-700",
    value: "text-emerald-700",
  },
  amber: {
    card: "border-amber-100 bg-amber-50",
    icon: "text-amber-600",
    label: "text-amber-700",
    value: "text-amber-700",
  },
  violet: {
    card: "border-violet-100 bg-violet-50",
    icon: "text-violet-600",
    label: "text-violet-700",
    value: "text-violet-700",
  },
  rose: {
    card: "border-rose-100 bg-rose-50",
    icon: "text-rose-600",
    label: "text-rose-700",
    value: "text-rose-700",
  },
};

const SummaryCard = ({ label, value, icon: Icon, tone }) => {
  const classes = SUMMARY_TONES[tone];

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border p-4 ${classes.card}`}
    >
      <div className={`rounded-lg bg-white p-2.5 shadow-sm ${classes.icon}`}>
        <Icon size={18} />
      </div>
      <div>
        <p className={`text-xs font-medium ${classes.label}`}>{label}</p>
        <p className={`mt-0.5 text-2xl font-bold ${classes.value}`}>{value}</p>
      </div>
    </div>
  );
};

const TimePill = ({ value, type }) => {
  if (!value) return <span className="text-slate-300">—</span>;
  const isIn = type === "in";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset ${
        isIn
          ? "bg-blue-50 text-blue-700 ring-blue-100"
          : "bg-emerald-50 text-emerald-700 ring-emerald-100"
      }`}
    >
      {isIn ? <LogIn size={12} /> : <LogOut size={12} />}
      {formatTime(value)}
    </span>
  );
};

const StatusBadge = ({ status }) => {
  const label = status || "Not Checked In";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${getStatusClasses(label)}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${getStatusDotClasses(label)}`} />
      {label}
    </span>
  );
};

const LeaveBadge = ({ leave }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-300">
    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
    {getLeaveLabel(leave)}
  </span>
);

// =========================================
// RCO (HR ATTENDANCE REQUEST) COMMENT MODAL
// =========================================

const RcoCommentModal = ({ rcoData, onClose }) => {
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!rcoData) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedComment = comment.trim();
    if (!trimmedComment) {
      toast.error("Please write a comment for HR.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await api.post("/attendance/request-hr", {
        comment: trimmedComment,
        date: rcoData.date,
      });

      toast.success(
        response.data?.message || "Attendance request sent to HR successfully."
      );
      setComment("");
      onClose();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to send HR attendance request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-800">Add Comment</h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
              <CalendarDays size={13} />
              {formatDate(rcoData.date)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label
              htmlFor="rco-comment"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              Comment
            </label>
            <textarea
              id="rco-comment"
              rows={4}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              disabled={submitting}
              placeholder="e.g. Forgot to add checkout"
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <LoaderCircle size={16} className="animate-spin" />}
              Submit
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================
// MY ATTENDANCE PAGE (ALL EMPLOYEES, HR INCLUDED)
// =========================================

const MyAttendance = () => {
  const today = getTodayDate();
  const [startDate, setStartDate] = useState(getCurrentWeekMonday());
  const [endDate, setEndDate] = useState(today);
  const [historyData, setHistoryData] = useState(null);
  const [historyRequests, setHistoryRequests] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [me, setMe] = useState(null);
  const [myAttendanceList, setMyAttendanceList] = useState([]);
  const [myLeaveByDate, setMyLeaveByDate] = useState({});
  const [companyHolidayDates, setCompanyHolidayDates] = useState([]);

  const [loading, setLoading] = useState(true);
  const [rcoData, setRcoData] = useState(null);

  // =========================================
  // LOAD DATA
  // =========================================

  const loadMyAttendance = useCallback(async () => {
    if (!startDate || !endDate || startDate > endDate) {
      toast.error("Start date cannot be after end date.");
      return;
    }

    setLoading(true);

    try {
      // 1) Own profile (to identify "me", also for HR)
      let profile = null;

      try {
        const profileRes = await api.get("/employees/profile/me");
        profile =
          profileRes.data?.employee ||
          profileRes.data?.profile ||
          profileRes.data?.data ||
          profileRes.data;
      } catch (error) {
        profile = null;
      }

      const myId = getEmployeeMongoId(profile);

      // 2) Attendance (HR gets everyone here, so pick only my own group)
      const response = await api.get("/attendance/date-range", {
        params: { startDate, endDate },
      });

      const records = response.data?.records || [];

      const myGroup =
        records.find(
          (group) => myId && getEmployeeMongoId(group.employee) === myId
        ) || (records.length === 1 ? records[0] : null);

      setMe(myGroup?.employee || profile);
      setMyAttendanceList(myGroup?.attendance || []);

      // 3) Company holidays
      const years = [
        ...new Set(
          getDateKeysBetween(startDate, endDate).map((key) => key.slice(0, 4))
        ),
      ];

      const holidayResponses = await Promise.all(
        years.map((year) =>
          api.get("/holidays/employee", { params: { year: Number(year) } })
        )
      );

      setCompanyHolidayDates([
        ...new Set(
          holidayResponses.flatMap((res) =>
            (res.data?.holidays || []).map((holiday) =>
              getAttendanceDateKey(holiday.date)
            )
          )
        ),
      ]);

      // 4) My approved leaves
      try {
        const leaveRes = await api.get("/leaves/my-requests");
        setMyLeaveByDate(buildMyLeaveMap(leaveRes.data?.requests || []));
      } catch (error) {
        setMyLeaveByDate({});
        toast.error(
          error.response?.data?.message || "Failed to load your approved leaves."
        );
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Failed to load attendance information."
      );
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadMyAttendance();
  }, [loadMyAttendance]);

  useEffect(() => {
    if (!historyData?.date) return;

    const fetchHistory = async () => {
      try {
        setHistoryLoading(true);
        setHistoryRequests([]);

        const response = await api.get(
          "/attendance/my-attendance-request-history",
          {
            params: {
              attendanceDate: historyData.date,
            },
          }
        );

        setHistoryRequests(response.data.requests || []);
      } catch (error) {
        console.error("Attendance History Error:", error);
        toast.error(
          error.response?.data?.message || "Failed to load history"
        );
      } finally {
        setHistoryLoading(false);
      }
    };

    fetchHistory();
  }, [historyData]);

  const closeHistory = () => {
    setHistoryData(null);
    setHistoryRequests([]);
  };

  // =========================================
  // ROWS (one per date, latest first)
  // Priority: Sunday > Company Holiday > Approved Leave > normal
  // =========================================

  const myAttendanceRows = useMemo(() => {
    const attendanceByDate = new Map(
      myAttendanceList.map((attendance) => [
        getAttendanceDateKey(attendance.attendanceDate),
        attendance,
      ])
    );

    return getDateKeysBetween(startDate, endDate)
      .filter((dateKey) => dateKey <= today)
      .reverse()
      .map((dateKey) => {
        const attendance = attendanceByDate.get(dateKey) || null;
        const sunday = isSunday(dateKey);
        const holiday = companyHolidayDates.includes(dateKey);

        const leave =
          !sunday && !holiday ? myLeaveByDate[dateKey] || null : null;

        let status = getDisplayStatus(attendance);

        if (!attendance?.checkIn && !attendance?.checkOut) {
          if (sunday) status = "Sunday";
          else if (holiday) status = "Company Holiday";
        }

        return {
          dateKey,
          attendance,
          sunday,
          holiday,
          leave,
          status,
          duration: getDuration(attendance?.checkIn, attendance?.checkOut),
        };
      });
  }, [myAttendanceList, companyHolidayDates, myLeaveByDate, startDate, endDate, today]);

  // =========================================
  // SUMMARY
  // =========================================

  const myAttendanceSummary = useMemo(() => {
    const summary = {
      records: 0,
      eligibleDays: 0,
      checkedIn: 0,
      checkedOut: 0,
      notCheckedIn: 0,
      paidLeaves: 0,
      unpaidLeaves: 0,
    };

    myAttendanceRows.forEach((row) => {
      const checkIn = row.attendance?.checkIn;
      const checkOut = row.attendance?.checkOut;
      const workingDay = !row.sunday && !row.holiday;

      if (checkIn || checkOut) summary.records += 1;
      if (checkIn) summary.checkedIn += 1;
      if (checkOut) summary.checkedOut += 1;

      // Office open days: Sunday and company holidays excluded
      if (workingDay) summary.eligibleDays += 1;

      if (workingDay && !checkIn && row.leave?.dayType !== "Full Day") {
        summary.notCheckedIn += 1;
      }

      summary.paidLeaves += row.leave?.paidDays || 0;
      summary.unpaidLeaves += row.leave?.unpaidDays || 0;
    });

    return summary;
  }, [myAttendanceRows]);

  const myEmpId = me?.empId || "—";

  // =========================================
  // EXPORT EXCEL
  // =========================================

  const handleExportMyAttendance = () => {
    if (!startDate || !endDate || startDate > endDate) {
      toast.error("Please select a valid date range.");
      return;
    }

    if (myAttendanceRows.length === 0) {
      toast.error("No attendance data available to export.");
      return;
    }

    const cellStyle = "border:1px solid #cbd5e1;padding:8px;text-align:center;";

    const bodyRows = myAttendanceRows
      .map((row) => {
        let background = "#ffffff";
        if (row.sunday) background = "#fee2e2";
        else if (row.holiday) background = "#fef3c7";
        else if (row.leave) background = "#d1fae5";

        let statusText = row.status;

        if (row.leave) {
          const leaveText = getLeaveLabel(row.leave);
          statusText =
            row.attendance?.checkIn || row.attendance?.checkOut
              ? `${row.status} | ${leaveText}`
              : leaveText;
        }

        const style = `${cellStyle}background-color:${background};`;

        return `
          <tr>
            <td style="${style}">${escapeHTML(formatDate(row.dateKey))}</td>
            <td style="${style}">${escapeHTML(myEmpId)}</td>
            <td style="${style}">${escapeHTML(formatTime(row.attendance?.checkIn))}</td>
            <td style="${style}">${escapeHTML(formatTime(row.attendance?.checkOut))}</td>
            <td style="${style}">${escapeHTML(row.duration)}</td>
            <td style="${style}">${escapeHTML(statusText)}</td>
          </tr>
        `;
      })
      .join("");

    const headCell = "background-color:#dbeafe;border:1px solid #cbd5e1;padding:8px;";

    const html = `
      <html>
        <head>
          <meta charset="UTF-8" />
          <style>
            table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 12px; }
          </style>
        </head>
        <body>
          <table>
            <thead>
              <tr>
                <th colspan="6" style="background-color:#1e40af;color:#ffffff;font-size:16px;padding:12px;text-align:center;border:1px solid #1e40af;">
                  ${escapeHTML(`My Attendance - ${formatDate(startDate)} to ${formatDate(endDate)}`)}
                </th>
              </tr>
              <tr>
                <th style="${headCell}">Date</th>
                <th style="${headCell}">Employee ID</th>
                <th style="${headCell}">Check In</th>
                <th style="${headCell}">Check Out</th>
                <th style="${headCell}">Duration</th>
                <th style="${headCell}">Status</th>
              </tr>
            </thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </body>
      </html>
    `;

    try {
      downloadExcelFile(html, `My_Attendance_${startDate}_to_${endDate}.xls`);
      toast.success("Attendance Excel file downloaded successfully.");
    } catch (error) {
      toast.error("Unable to export attendance.");
    }
  };

  // =========================================
  // UI
  // =========================================

  // Card order as shown on screen
  const summaryCards = [
    {
      label: "My Records",
      value: myAttendanceSummary.records,
      icon: Users,
      tone: "slate",
    },
    {
      label: "Eligible Days",
      value: myAttendanceSummary.eligibleDays,
      icon: CalendarDays,
      tone: "cyan",
    },
    {
      label: "Checked In",
      value: myAttendanceSummary.checkedIn,
      icon: LogIn,
      tone: "blue",
    },
    {
      label: "Checked Out",
      value: myAttendanceSummary.checkedOut,
      icon: CheckCircle2,
      tone: "emerald",
    },
    {
      label: "Not Checked In",
      value: myAttendanceSummary.notCheckedIn,
      icon: AlertCircle,
      tone: "amber",
    },
    {
      label: "Paid Leaves",
      value: myAttendanceSummary.paidLeaves,
      icon: CalendarCheck,
      tone: "violet",
    },
    {
      label: "Unpaid Leaves",
      value: myAttendanceSummary.unpaidLeaves,
      icon: CalendarX,
      tone: "rose",
    },
  ];

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* PAGE HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
            <CalendarDays size={24} />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-800">My Attendance</h1>
            <p className="mt-1 text-sm text-slate-500">
              View your attendance history.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadMyAttendance}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* FILTERS */}
        <div className="space-y-5 border-b border-slate-200 p-5">
          <div className="flex items-center gap-2">
            <UserRound size={19} className="text-blue-600" />
            <h2 className="text-lg font-bold text-slate-800">
              My Attendance History
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="my-attendance-start-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
                From Date
              </label>
              <input
                id="my-attendance-start-date"
                type="date"
                value={startDate}
                max={today}
                onChange={(event) => setStartDate(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label
                htmlFor="my-attendance-end-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
                End Date
              </label>
              <input
                id="my-attendance-end-date"
                type="date"
                value={endDate}
                min={startDate}
                max={today}
                onChange={(event) => setEndDate(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleExportMyAttendance}
              disabled={loading || myAttendanceRows.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={17} />
              Export Excel
            </button>
          </div>
        </div>

        {/* LEGEND */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-100 px-5 py-3 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm bg-rose-200 ring-1 ring-rose-300" />
            Sunday
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm bg-amber-200 ring-1 ring-amber-300" />
            Company Holiday
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm bg-emerald-200 ring-1 ring-emerald-300" />
            Approved Leave
          </span>
        </div>

        {/* SUMMARY */}
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4 xl:grid-cols-7">
          {summaryCards.map((card) => (
            <SummaryCard key={card.label} {...card} />
          ))}
        </div>

        {/* TABLE */}
        <div className="px-5 pb-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 p-10 text-sm text-slate-500">
              <LoaderCircle size={18} className="animate-spin" />
              Loading attendance...
            </div>
          ) : myAttendanceRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-10 text-center">
              <CalendarDays size={32} className="mx-auto text-slate-300" />
              <p className="mt-3 font-medium text-slate-700">
                No attendance records found
              </p>
              <p className="mt-1 text-sm text-slate-500">
                No attendance information is available for this date range.
              </p>
            </div>
          ) : (
            <DualScrollTable maxHeight="68vh">
              <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {[
                      "Date",
                      "Employee ID",
                      "Check In",
                      "Check Out",
                      "Duration",
                      "Status",
                      "HR Attendance Request",
                      "View RCO History",
                    ].map((heading) => (
                      <th
                        key={heading}
                        className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-xs font-semibold tracking-wide text-slate-500"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {myAttendanceRows.map((row) => {
                    const rowBg = row.sunday
                      ? "bg-rose-50/70"
                      : row.holiday
                        ? "bg-amber-50/70"
                        : row.leave
                          ? "bg-emerald-50"
                          : "bg-white";

                    const hasAttendance = Boolean(
                      row.attendance?.checkIn || row.attendance?.checkOut
                    );

                    const cell = `border-b border-slate-100 px-5 py-3.5 group-hover:bg-blue-50/60 ${rowBg}`;

                    return (
                      <tr key={row.dateKey} className="group">
                        <td className={`${cell} text-slate-600`}>
                          <span className="inline-flex items-center gap-2">
                            <CalendarDays size={14} className="text-slate-400" />
                            {formatDate(row.dateKey)}
                          </span>
                        </td>

                        <td className={cell}>
                          <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-600">
                            {myEmpId}
                          </span>
                        </td>

                        <td className={cell}>
                          <TimePill value={row.attendance?.checkIn} type="in" />
                        </td>

                        <td className={cell}>
                          <TimePill value={row.attendance?.checkOut} type="out" />
                        </td>

                        <td className={cell}>
                          {row.duration === "—" ? (
                            <span className="text-slate-300">—</span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
                              <Clock size={12} />
                              {row.duration}
                            </span>
                          )}
                        </td>

                        <td className={cell}>
                          {row.leave && !hasAttendance ? (
                            <LeaveBadge leave={row.leave} />
                          ) : (
                            <div className="flex flex-col items-start gap-1.5">
                              <StatusBadge status={row.status} />
                              {row.leave && <LeaveBadge leave={row.leave} />}
                            </div>
                          )}
                        </td>

                        <td className={cell}>
                          <button
                            type="button"
                            onClick={() =>
                              setRcoData({
                                date: row.dateKey,
                                employeeId: myEmpId,
                                attendance: row.attendance,
                              })
                            }
                            className="inline-flex items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-bold text-blue-700 transition hover:border-blue-300 hover:bg-blue-100"
                          >
                            RCO
                          </button>
                        </td>

                        <td className={cell}>
                          <button
                            type="button"
                            onClick={() =>
                              setHistoryData({
                                date: row.dateKey,
                                employeeId: myEmpId,
                              })
                            }
                            className="inline-flex items-center justify-center rounded-lg border border-purple-200 bg-purple-50 px-3.5 py-1.5 text-xs font-bold text-purple-700 transition hover:border-purple-300 hover:bg-purple-100"
                          >
                            View History
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DualScrollTable>
          )}
        </div>

        {/* FOOTER */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500">
          Showing{" "}
          <span className="font-semibold text-slate-700">
            {myAttendanceSummary.records}
          </span>{" "}
          attendance record{myAttendanceSummary.records === 1 ? "" : "s"}
          {` across ${myAttendanceRows.length} days`}.
        </div>
      </div>

      {/* HISTORY MODAL */}
      {historyData && (
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeHistory();
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-800">
                  Attendance Request History
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Date: {formatDate(historyData.date)}
                </p>
              </div>

              <button
                type="button"
                onClick={closeHistory}
                aria-label="Close"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-red-500"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto p-6">
              {historyLoading ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Loading attendance history...
                </div>
              ) : historyRequests.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="font-semibold text-slate-600">
                    No Request History Found
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    No attendance requests found for this date.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {historyRequests.map((item, index) => (
                    <div
                      key={item._id}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <span className="text-sm font-bold text-slate-700">
                          Request #{historyRequests.length - index}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            item.status === "Done" && item.isSubmitted
                              ? "bg-emerald-50 text-emerald-700"
                              : item.status === "Done"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {item.status === "Done"
                            ? item.isSubmitted
                              ? "HR Responded & Submitted"
                              : "HR Marked Done · Not Submitted"
                            : "Not Responded by HR"}
                        </span>
                      </div>

                      <p className="whitespace-pre-wrap text-sm text-slate-700">
                        {item.request}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={closeHistory}
                className="rounded-lg bg-slate-800 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {rcoData && (
        <RcoCommentModal rcoData={rcoData} onClose={() => setRcoData(null)} />
      )}
    </div>
  );
};

export default MyAttendance;