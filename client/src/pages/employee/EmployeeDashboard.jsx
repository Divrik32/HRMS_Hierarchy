import { useState, useEffect } from "react";
import api from "../../api/axios";
import { toast } from "react-toastify";
import { Pencil, Send, X } from "lucide-react";
import { useParams } from "react-router-dom";
import {
  selectCompletedTimesheetDrafts,
  removeSavedCompletedTimesheets,
  removeSavedDraftsByClientTimesheetIds
} from "../../redux/slices/timesheetSlice";
import { useDispatch, useSelector } from "react-redux";

/* ---------- Employee Profile API ---------- */

const API_BASE_URL = api.defaults.baseURL.replace(/\/+$/, "");

const EMPLOYEE_PROFILE_URL = "/employees/profile/me";

const ATTENDANCE_REPORT_URL = "/attendance/last-18-days-working-report";

const TIMESHEET_WEEKLY_STATUS_URL = "/timesheets/my-weekly-status";

/* ---------- Small pieces ---------- */
const Card = ({ title, subtitle, children, className = "" }) => (
  <div className={`bg-white rounded-2xl border border-slate-200 p-5 ${className}`}>
    {title && <h2 className="text-sm font-bold text-slate-900">{title}</h2>}
    {subtitle && <p className="text-xs text-sky-600 mt-1 mb-4">{subtitle}</p>}
    {children}
  </div>
);

const Stat = ({ value, label }) => (
  <div className="bg-slate-100 rounded-xl px-4 py-3">
    <div className="text-xl font-bold text-slate-900">{value}</div>
    <div className="text-xs text-slate-500 mt-1">{label}</div>
  </div>
);
const getCheckInTimestamp = (attendance) => {
  if (!attendance?.checkIn) return null;

  const checkIn = String(attendance.checkIn).trim();

  // Full ISO date-time
  if (/^\d{4}-\d{2}-\d{2}T/.test(checkIn)) {
    const timestamp = new Date(checkIn).getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
  }

  const attendanceDate =
    attendance.attendanceDate ||
    attendance.date ||
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

  const timestamp = new Date(
    `${String(attendanceDate).slice(0, 10)}T${checkIn}+05:30`
  ).getTime();

  return Number.isNaN(timestamp) ? null : timestamp;
};
/* ---------- Header ---------- */

// Profile loading হওয়ার সময় (role জানার আগে) এই skeleton দেখাবে
const HeaderSkeleton = () => (
  <div className="rounded-2xl bg-[#348aaf] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
    <div className="flex items-center gap-4 min-w-0">
      <div className="w-14 h-14 shrink-0 rounded-full p-[3px] border-2 border-orange-500 flex items-center justify-center overflow-hidden">
        <div className="w-full h-full rounded-full bg-[#4f2ff5] flex items-center justify-center font-bold">
          ...
        </div>
      </div>

      <div className="min-w-0">
        <h1 className="text-2xl font-bold leading-tight">Loading...</h1>
        <p className="text-sm mt-0.5">Loading employee profile...</p>
      </div>
    </div>

    <div className="text-right">
      <div className="text-4xl font-bold tracking-wider tabular-nums">
        00:00:00
      </div>

      <p className="text-[11px] text-yellow-200 mt-1">Not started</p>

      <div className="flex gap-3 justify-end mt-3">
        <button
          disabled
          className="px-5 py-2 rounded-lg bg-[#00d38a]/50 text-slate-900/60 text-sm font-semibold cursor-not-allowed"
        >
          Start day
        </button>

        <button
          disabled
          className="px-5 py-2 rounded-lg bg-[#f70254] text-white text-sm font-semibold opacity-50 cursor-not-allowed"
        >
          End day
        </button>
      </div>
    </div>
  </div>
);

// employee data এখন parent (EmployeeDashboard) থেকে আসে, তাই এখানে আর profile fetch হয় না
const Header = ({ employee }) => {
  const [seconds, setSeconds] = useState(0);
  const [attendance, setAttendance] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [hasFullDayLeave, setHasFullDayLeave] = useState(false);
  const dispatch = useDispatch();

const companyId =
  employee?.companyId?._id ||
  employee?.companyId ||
  "";

const employeeMongoId  = employee?._id || "";

const timesheetScopeKey =
  companyId && employeeMongoId
    ? `${companyId}:${employeeMongoId}`
    : "";

const completedTimesheetDrafts = useSelector((state) =>
  selectCompletedTimesheetDrafts(state, timesheetScopeKey)
);
  const fetchAttendance = async () => {
    try {
      const response = await api.get("/attendance/my-attendance");
      const result = response.data;

      const records = Array.isArray(result.attendance)
        ? result.attendance
        : Array.isArray(result.records)
        ? result.records
        : result.attendance
        ? [result.attendance]
        : [];

      const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());

      const todayRecord = records.find((record) => {
        const date = record.attendanceDate || record.date;
        return date && String(date).slice(0, 10) === today;
      });

      setAttendance(todayRecord || null);
    } catch (error) {
      console.error(
        "Attendance Fetch Error:",
        error.response?.data || error.message
      );
    }
  };

  // =====================================================
// CHECK TODAY'S APPROVED FULL DAY LEAVE
// =====================================================

const fetchTodayLeave = async () => {
  try {
    const response = await api.get("/leaves/my-requests");

    const requests = Array.isArray(response.data.requests)
      ? response.data.requests
      : [];

    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const hasLeave = requests.some((request) => {
      if (request.status !== "Approved") return false;

      return request.leaveDates?.some((leave) => {
        if (leave.dayType !== "Full Day") return false;

        const leaveDate = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(leave.date));

        return leaveDate === today;
      });
    });

    setHasFullDayLeave(hasLeave);
  } catch (error) {
    console.error(
      "Today Leave Fetch Error:",
      error.response?.data || error.message
    );
  }
};

useEffect(() => {
  fetchAttendance();
  fetchTodayLeave();

  const handleAttendanceUpdate = () => {
    fetchAttendance();
  };

  window.addEventListener(
    "employee-attendance-updated",
    handleAttendanceUpdate
  );

  return () => {
    window.removeEventListener(
      "employee-attendance-updated",
      handleAttendanceUpdate
    );
  };
}, []);

  const isCheckedIn = Boolean(attendance?.checkIn);
  const isCheckedOut = Boolean(attendance?.checkOut);
  const running = isCheckedIn && !isCheckedOut;

  useEffect(() => {
    if (!attendance?.checkIn) {
      setSeconds(0);
      return;
    }

    const checkInTime = getCheckInTimestamp(attendance);

    if (!checkInTime) {
      setSeconds(0);
      return;
    }

    // Check Out হলে Check Out time, নাহলে বর্তমান সময়
    const endTime = attendance.checkOut
      ? new Date(attendance.checkOut).getTime()
      : Date.now();

    if (Number.isNaN(endTime)) {
      setSeconds(0);
      return;
    }

    const elapsed = Math.max(0, Math.floor((endTime - checkInTime) / 1000));

    setSeconds(elapsed);

    // Check Out হয়ে গেলে timer আর চলবে না
    if (attendance.checkOut) return;

    const interval = setInterval(() => {
      setSeconds(Math.max(0, Math.floor((Date.now() - checkInTime) / 1000)));
    }, 1000);

    return () => clearInterval(interval);
  }, [
    attendance?.checkIn,
    attendance?.checkOut,
    attendance?.attendanceDate,
    attendance?.date,
  ]);

  const notifyAttendanceUpdate = () => {
    window.dispatchEvent(new Event("employee-attendance-updated"));
  };

const handleStartDay = async () => {
  if (actionLoading || running || isCheckedOut) return;

  // Check approved full-day leave
  if (hasFullDayLeave) {
    window.alert(
      "You are on leave today. You cannot start your day."
    );
    return;
  }

  try {
    setActionLoading(true);

    const response = await api.post("/attendance/check-in");

    if (!response.data.success) {
      throw new Error(response.data.message || "Unable to check in.");
    }

    toast.success(response.data.message || "Check-in successful.");

    await fetchAttendance();
    notifyAttendanceUpdate();
  } catch (error) {
    toast.error(
      error.response?.data?.message || error.message || "Check-in failed."
    );
  } finally {
    setActionLoading(false);
  }
};

const handleEndDay = () => {
  if (actionLoading || !running) return;

  toast.info(
    <div>
      <p className="text-sm font-semibold">
        Are you sure you want to end your day?
      </p>

      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={async () => {
            toast.dismiss();

            try {
              setActionLoading(true);

              // 1. Validate Redux scope
              if (!timesheetScopeKey) {
                throw new Error(
                  "Employee or company information is missing."
                );
              }

              // 2. Copy completed Redux drafts
              const draftsToSync = completedTimesheetDrafts.map(
                (draft) => ({ ...draft })
              );

              // 3. Save completed drafts before checkout
if (draftsToSync.length > 0) {
  const syncResponse = await api.post(
    "/timesheets/sync-completed-drafts",
    { drafts: draftsToSync }
  );

  const syncData = syncResponse.data;

  const savedIds = Array.isArray(
    syncData?.savedClientTimesheetIds
  )
    ? syncData.savedClientTimesheetIds
    : [];

  // If every draft was successfully saved,
  // all submitted IDs are confirmed.
  const idsToRemove = syncData?.savedClientTimesheetIds || [];

  // Remove matching drafts from every Redux scope.
  if (idsToRemove.length > 0) {
    dispatch(
      removeSavedDraftsByClientTimesheetIds({
        clientTimesheetIds: idsToRemove,
      })
    );
  }

  // Do not checkout if any draft failed.
  if (
    syncData?.success !== true ||
    idsToRemove.length !== draftsToSync.length
  ) {
    throw new Error(
      syncData?.message ||
      "Some completed timesheets could not be saved."
    );
  }
}

              // 6. All completed drafts saved — now checkout
              const response = await api.patch(
                "/attendance/check-out"
              );

              if (!response.data.success) {
                throw new Error(
                  response.data.message ||
                    "Unable to end your day."
                );
              }

              toast.success(
                response.data.message || "Day ended successfully."
              );

              await fetchAttendance();
              notifyAttendanceUpdate();

            } catch (error) {
              toast.error(
                error.response?.data?.message ||
                  error.message ||
                  "Failed to end your day."
              );
            } finally {
              setActionLoading(false);
            }
          }}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
        >
          OK
        </button>
      </div>
    </div>,
    {
      autoClose: false,
      closeOnClick: false,
      draggable: false,
    }
  );
};

  const pad = (n) => String(n).padStart(2, "0");

  const time = `${pad(Math.floor(seconds / 3600))}:${pad(
    Math.floor((seconds % 3600) / 60)
  )}:${pad(seconds % 60)}`;

  const employeeName = employee?.name || "Employee";
  const profilePic = employee?.profilePic?.trim();
  const API_ORIGIN = new URL(API_BASE_URL).origin;

  const profilePicUrl = profilePic
    ? profilePic.startsWith("http")
      ? profilePic
      : profilePic.startsWith("/uploads/")
      ? `${API_ORIGIN}${profilePic}`
      : profilePic.startsWith("uploads/")
      ? `${API_ORIGIN}/${profilePic}`
      : `${API_ORIGIN}/uploads/${profilePic.replace(/^\/+/, "")}`
    : null;

  const initials = employeeName
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
const roleName = getRoleName(employee).trim().toLowerCase();

const isHR = ["hr", "head recruiter"].includes(roleName);

const employeeRole = employee?.roleId?.roleName || "—";
const employeeId = employee?.empId || "—";
const department = employee?.departmentId?.departmentName || "—";
const joiningDate = employee?.joiningDate || "—";

const reportsTo = isHR
  ? "Super Admin"
  : ["vp", "vice president"].includes(roleName)
  ? "CEO"
  : employee?.reportsTo || "—";

  return (
    <div className="rounded-2xl bg-[#348aaf] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4 min-w-0">
        <div className="w-14 h-14 shrink-0 rounded-full p-[3px] border-2 border-orange-500 flex items-center justify-center overflow-hidden">
          {profilePicUrl ? (
            <img
              src={profilePicUrl}
              alt={employeeName}
              className="w-full h-full rounded-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                e.currentTarget.nextElementSibling.style.display = "flex";
              }}
            />
          ) : null}

          <div
            className={`w-full h-full rounded-full bg-[#4f2ff5] items-center justify-center font-bold ${
              !profilePicUrl ? "flex" : "hidden"
            }`}
          >
            {initials}
          </div>
        </div>

        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight">{employeeName}</h1>

          <p className="text-sm mt-0.5">
            {`${employeeRole} · ${employeeId} · ${department}`}
          </p>

          <div className="flex flex-wrap gap-2 mt-2">
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#0b2f45]">
              Joined {joiningDate}
            </span>

            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#0b2f45]">
              Reports to {reportsTo}
            </span>
          </div>
        </div>
      </div>

      <div className="text-right">
        <div className="text-4xl font-bold tracking-wider tabular-nums">
          {time}
        </div>

        <p className="text-[11px] text-yellow-200 mt-1">
          {running ? "Running" : isCheckedOut ? "Day completed" : "Not started"}
        </p>

        <div className="flex gap-3 justify-end mt-3">
          <button
            onClick={handleStartDay}
            disabled={running || isCheckedOut || actionLoading}
            className="px-5 py-2 rounded-lg bg-[#02e8ab] text-slate-900 text-sm font-semibold border-b-2 border-[#017a56] shadow-[0_2px_4px_rgba(0,0,0,0.25)] transition-all duration-150 hover:-translate-y-px hover:brightness-120 active:translate-y-px disabled:bg-[#00d38a]/50 disabled:text-slate-900/60 disabled:border-transparent disabled:shadow-none disabled:cursor-not-allowed"
          >
            {actionLoading && !running ? "Please wait..." : "Start day"}
          </button>

          <button
            onClick={handleEndDay}
            disabled={!running || actionLoading}
            className="px-5 py-2 rounded-lg bg-[#f70254] text-white text-sm font-semibold border-b-2 border-[#7d2340] shadow-[0_2px_4px_rgba(0,0,0,0.25)] transition-all duration-150 enabled:hover:-translate-y-px enabled:hover:brightness-120 disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed"
          >
            End day
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------- Attendance API ---------- */

const formatMinutes = (minutes = 0) => {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}h ${String(mins).padStart(2, "0")}m`;
};

const formatDay = (dateString) => {
  if (!dateString) return "—";
  const date = new Date(`${dateString}T00:00:00`);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
};

/* ---------- Progress ---------- */
const Progress = () => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const fetchReport = async () => {
      try {
        const response = await api.get(ATTENDANCE_REPORT_URL);

        const result = response.data;

        if (!result.success) {
          throw new Error(result.message || "Unable to load attendance report.");
        }

        if (active) {
          setReport(result);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load attendance report."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchReport();

    // Running attendance থাকলে প্রতি মিনিটে refresh হবে।
    const interval = setInterval(fetchReport, 60000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const records = report?.records || [];

  const validRecords = records.filter(
    (record) =>
      record.workingMinutes !== null && record.workingMinutes !== undefined
  );

  const totalMinutes = validRecords.reduce(
    (sum, record) => sum + Number(record.workingMinutes || 0),
    0
  );

  const averageMinutes = report?.averageWorkingMinutes ?? 0;

  const daysAtLeast8Hours = validRecords.filter(
    (record) => Number(record.workingMinutes) >= 480
  ).length;

  const daysUnder8Hours = validRecords.filter(
    (record) => Number(record.workingMinutes) < 480
  ).length;

  const dailyRecords = [...records].slice(-18);

  const maxMinutes = Math.max(
    528,
    ...dailyRecords.map((record) => Number(record.workingMinutes || 0))
  );

  return (
    <Card
      title="Progress this month"
      subtitle="Daily working hours for your last 18 attendance days. Target is 8 hours."
    >
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">
          Loading attendance report...
        </div>
      ) : error ? (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700">
          {error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat value={formatMinutes(totalMinutes)} label="Hours logged" />
            <Stat value={formatMinutes(averageMinutes)} label="Daily average" />
            <Stat
              value={`${daysAtLeast8Hours}/${validRecords.length}`}
              label="Days at 8 hours or more"
            />
            <Stat
              value={`${daysUnder8Hours} days`}
              label="Days under 8 hours"
            />
          </div>

          {dailyRecords.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No check-in records found.
            </div>
          ) : (
            <>
              <div className="relative mt-6 h-40">
                {/* 8-hour target line */}
                <div
                  className="absolute left-0 right-0 border-t border-dashed border-slate-400 z-10"
                  style={{ bottom: `${(480 / maxMinutes) * 100}%` }}
                />

                <div className="absolute inset-0 flex items-end gap-1.5 sm:gap-2">
                  {dailyRecords.map((record, index) => {
                    const minutes = Number(record.workingMinutes || 0);
                    const isRunning = record.isRunning === true;

                    return (
                      <div
                        key={`${record.attendanceDate}-${index}`}
                        className="flex-1 h-full flex items-end min-w-0"
                        title={`${formatDay(record.attendanceDate)}: ${
                          record.workingMinutes == null
                            ? "No completed duration"
                            : formatMinutes(minutes)
                        }${isRunning ? " (Running)" : ""}`}
                      >
                        <div
                          className={`w-full rounded-t ${
                            isRunning
                              ? "bg-emerald-600"
                              : minutes >= 480
                              ? "bg-indigo-600"
                              : "bg-orange-600"
                          }`}
                          style={{
                            height: `${
                              record.workingMinutes == null
                                ? 0
                                : Math.max(2, (minutes / maxMinutes) * 100)
                            }%`,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-1.5 sm:gap-2 mt-1">
                {dailyRecords.map((record, index) => (
                  <span
                    key={`${record.attendanceDate}-label-${index}`}
                    className="flex-1 min-w-0 text-center text-[9px] sm:text-[10px] text-slate-500"
                  >
                    {record.attendanceDate?.slice(-2)}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-2 mt-3 text-[11px] text-slate-500">
                <span className="flex items-center gap-1">
                  <i className="w-2 h-2 rounded-sm bg-indigo-600" />8 hours or
                  more
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2 h-2 rounded-sm bg-orange-600" />
                  Under 8 hours
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2 h-2 rounded-full bg-emerald-600" />
                  Today, running
                </span>
              </div>
            </>
          )}
        </>
      )}
    </Card>
  );
};


/* ---------- Employee Calendar: HR Declared Holidays ---------- */

const Calendar = () => {
  const today = new Date();

  const [calendarDate, setCalendarDate] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );

  const [selectedHoliday, setSelectedHoliday] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  // Normalize both ISO date and YYYY-MM-DD into YYYY-MM-DD
  const getDateKey = (date) => {
    if (!date) return "";

    return String(date).slice(0, 10);
  };

  // Fetch holidays declared by HR for the employee's company
  useEffect(() => {
    let active = true;

    const fetchHolidays = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get("/holidays/employee/all");

        if (!response.data?.success) {
          throw new Error(
            response.data?.message || "Unable to load company holidays."
          );
        }

        if (active) {
          setHolidays(
            Array.isArray(response.data.holidays)
              ? response.data.holidays
              : []
          );
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load company holidays."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchHolidays();

    return () => {
      active = false;
    };
  }, [retryCount]);

  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();

  const monthName = calendarDate.toLocaleString("en-IN", {
    month: "long",
  });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Get all HR-declared holidays for the currently selected month
  const holidaysForMonth = holidays.filter((holiday) => {
    const dateKey = getDateKey(holiday.date);

    if (!dateKey) return false;

    const [holidayYear, holidayMonth] = dateKey
      .split("-")
      .map(Number);

    return (
      holidayYear === year &&
      holidayMonth === month + 1
    );
  });

  // Find holiday for a particular calendar date
  const getHoliday = (day) => {
    const dateString = [
      year,
      String(month + 1).padStart(2, "0"),
      String(day).padStart(2, "0"),
    ].join("-");

    return holidaysForMonth.find(
      (holiday) => getDateKey(holiday.date) === dateString
    );
  };

  const isToday = (day) => {
    return (
      today.getFullYear() === year &&
      today.getMonth() === month &&
      today.getDate() === day
    );
  };

  const formatHolidayDate = (date) => {
    const dateKey = getDateKey(date);

    if (!dateKey) return "—";

    return new Date(`${dateKey}T00:00:00Z`).toLocaleDateString(
      "en-IN",
      {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }
    );
  };

  const previousMonth = () => {
    if (year <= 2025 && month === 0) return;

    setCalendarDate(new Date(year, month - 1, 1));
    setSelectedHoliday(null);
  };

  const nextMonth = () => {
    if (year >= 2027 && month === 11) return;

    setCalendarDate(new Date(year, month + 1, 1));
    setSelectedHoliday(null);
  };

  const calendarCells = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <Card>
      {/* Calendar Header */}

      <div className="mb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={previousMonth}
          disabled={year === 2025 && month === 0}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-30"
          title="Previous month"
        >
          ‹
        </button>

        <div className="text-center">
          <h3 className="text-sm font-bold text-slate-900">
            {monthName} {year}
          </h3>

          <p className="text-[10px] text-sky-600">
            HR Declared Company Holidays
          </p>
        </div>

        <button
          type="button"
          onClick={nextMonth}
          disabled={year === 2027 && month === 11}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-30"
          title="Next month"
        >
          ›
        </button>
      </div>

      {/* Loading */}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">
          Loading company holidays...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-center">
          <p className="text-sm text-rose-700">{error}</p>

          <button
            type="button"
            onClick={() => setRetryCount((prev) => prev + 1)}
            className="mt-3 text-xs font-semibold text-blue-600 hover:underline"
          >
            Try Again
          </button>
        </div>
      ) : (
        <>
          {/* Weekdays */}

          <div className="mb-2 grid grid-cols-7 text-center text-[10px] font-semibold text-slate-500">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
              (day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              )
            )}
          </div>

          {/* Calendar Dates */}

          <div className="grid grid-cols-7 gap-y-1">
            {calendarCells.map((day, index) => {
              if (!day) {
                return <div key={`empty-${index}`} />;
              }

              const holiday = getHoliday(day);
              const todayDate = isToday(day);

              const holidayName =
                holiday?.name ||
                holiday?.holidayName ||
                "Company Holiday";

              const isSelected =
                holiday &&
                selectedHoliday?._id === holiday._id;

              return (
                <div
                  key={day}
                  className="flex items-center justify-center"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedHoliday(holiday || null)
                    }
                    title={
                      holiday
                        ? holidayName
                        : `${day} ${monthName}`
                    }
                    className={`relative flex h-9 w-9 items-center justify-center rounded-lg text-xs transition-all
                      ${
                        holiday
                          ? "bg-rose-100 font-bold text-rose-700 hover:bg-rose-200"
                          : "text-slate-600 hover:bg-slate-100"
                      }
                      ${
                        todayDate
                          ? "ring-2 ring-indigo-700 ring-offset-1"
                          : ""
                      }
                      ${
                        isSelected
                          ? "ring-2 ring-rose-500"
                          : ""
                      }
                    `}
                  >
                    {day}

                    {holiday && (
                      <span className="absolute bottom-1 h-1 w-1 rounded-full bg-rose-600" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Legend */}

          <div className="mt-4 flex flex-wrap items-center gap-4 text-[10px] text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full ring-2 ring-indigo-700" />
              Today
            </div>

            <div className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-rose-100" />
              HR Declared Holiday
            </div>
          </div>

          {/* Selected Holiday */}

          {selectedHoliday && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3">
              <div className="text-xs font-semibold text-rose-800">
                {selectedHoliday.name ||
                  selectedHoliday.holidayName ||
                  "Company Holiday"}
              </div>

              <div className="mt-1 text-[10px] text-rose-600">
                {formatHolidayDate(selectedHoliday.date)}
              </div>
            </div>
          )}

          {/* All Holidays for Selected Month */}

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900">
                Holidays in {monthName}
              </h4>

              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                {holidaysForMonth.length}
              </span>
            </div>

            {holidaysForMonth.length === 0 ? (
              <p className="rounded-lg bg-slate-50 py-3 text-center text-xs text-slate-400">
                No declared holidays this month.
              </p>
            ) : (
              <div className="space-y-2">
                {holidaysForMonth.map((holiday) => {
                  const dateKey = getDateKey(holiday.date);

                  const holidayDate = new Date(
                    `${dateKey}T00:00:00Z`
                  );

                  return (
                    <button
                      key={holiday._id || dateKey}
                      type="button"
                      onClick={() => setSelectedHoliday(holiday)}
                      className="flex w-full items-center gap-3 rounded-xl bg-slate-50 p-2.5 text-left transition hover:bg-rose-50"
                    >
                      <div className="flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                        <span className="text-sm font-bold leading-none">
                          {holidayDate.getUTCDate()}
                        </span>

                        <span className="text-[9px]">
                          {holidayDate.toLocaleString("en-IN", {
                            month: "short",
                            timeZone: "UTC",
                          })}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-800">
                          {holiday.name ||
                            holiday.holidayName ||
                            "Company Holiday"}
                        </div>

                        <div className="text-[10px] text-slate-500">
                          {formatHolidayDate(holiday.date)}
                        </div>
                      </div>

                      <span className="shrink-0 rounded-full bg-rose-100 px-2 py-1 text-[9px] font-semibold text-rose-700">
                        {holiday.type ||
                          holiday.holidayType ||
                          "Holiday"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
};


/* ---------- Days under 8 hours ---------- */
const UnderEight = () => {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const fetchReport = async () => {
      try {
        const response = await api.get(ATTENDANCE_REPORT_URL);

        const result = response.data;

        if (!result.success) {
          throw new Error(result.message || "Unable to load attendance report.");
        }

        if (active) {
          setRecords(result.records || []);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load attendance report."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchReport();

    const interval = setInterval(fetchReport, 60000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const shortRecords = records
    .filter(
      (record) =>
        record.workingMinutes !== null &&
        record.workingMinutes !== undefined &&
        Number(record.workingMinutes) < 480
    )
    .reverse()
    .slice(0, 4);

  const totalShortfall = shortRecords.reduce(
    (sum, record) =>
      sum + Math.max(0, 480 - Number(record.workingMinutes || 0)),
    0
  );

  const formatTime = (value) => {
    if (!value) return "—";

    return new Date(value).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Kolkata",
    });
  };

  return (
    <Card
      title="Days under 8 hours"
      subtitle={
        loading
          ? "Loading attendance records..."
          : `${shortRecords.length} days, ${formatMinutes(totalShortfall)} short in total.`
      }
    >
      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">
          Loading attendance records...
        </div>
      ) : error ? (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700">
          {error}
        </div>
      ) : shortRecords.length === 0 ? (
        <div className="rounded-xl bg-emerald-50 p-5 text-center text-sm text-emerald-700">
          Great! No attendance days below 8 hours.
        </div>
      ) : (
        <div className="space-y-3">
          {shortRecords.slice(0, 8).map((record, index) => {
            const workedMinutes = Number(record.workingMinutes || 0);
            const shortMinutes = Math.max(0, 480 - workedMinutes);
            const percentage = Math.min(100, (workedMinutes / 480) * 100);

            return (
              <div
                key={`${record.attendanceDate}-${index}`}
                className="flex items-center gap-3 sm:gap-4 bg-slate-100 rounded-xl px-3 sm:px-4 py-3"
              >
                <div className="w-14 shrink-0">
                  <div className="text-sm font-bold text-slate-900">
                    {formatDay(record.attendanceDate)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {record.attendanceDate
                      ? new Date(
                          `${record.attendanceDate}T00:00:00`
                        ).toLocaleDateString("en-IN", {
                          weekday: "short",
                        })
                      : ""}
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        record.isRunning ? "bg-emerald-600" : "bg-orange-600"
                      }`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>

                  <div className="text-[10px] text-slate-500 mt-1">
                    {formatMinutes(workedMinutes)} worked
                    {" · "}
                    {formatTime(record.checkIn)} to{" "}
                    {record.isRunning ? "Running" : formatTime(record.checkOut)}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  {record.isRunning ? (
                    <div className="text-[10px] font-semibold text-emerald-700">
                      Running
                    </div>
                  ) : (
                    <div className="text-sm font-bold text-orange-700">
                      −{formatMinutes(shortMinutes)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
};

/* ---------- Timesheet status ---------- */

const statusConfig = {
  Approved: {
    color: "#0f8a6a",
    text: "text-emerald-800",
    bg: "bg-emerald-100",
    label: "Approved",
  },
  Rejected: {
    color: "#dc2626",
    text: "text-red-800",
    bg: "bg-red-100",
    label: "Rejected",
  },
  Pending: {
    color: "#d97706",
    text: "text-amber-800",
    bg: "bg-amber-100",
    label: "Pending",
  },
  "Updated Pending": {
    color: "#4f46e5",
    text: "text-indigo-800",
    bg: "bg-[#b546e5]/40",
    label: "Updated Pending",
  },
  "No timesheets": {
    color: "#d97706",
    text: "text-amber-800",
    bg: "bg-amber-100",
    label: "No timesheets",
  },
};

const summaryItems = [
  { key: "approved", label: "Approved", color: "#0f8a6a" },
  { key: "pending", label: "Pending", color: "#d97706" },
  { key: "updatedPending", label: "Updated Pending", color: "#bd46e5" },
  { key: "rejected", label: "Rejected", color: "#dc2626" },
];

/* ---------- Dynamic Donut ---------- */

const Donut = ({ summary = {} }) => {
  const total = Number(summary.totalTimesheets || 0);

  const r = 44;
  const circumference = 2 * Math.PI * r;

  const segments = summaryItems.map((item) => ({
    ...item,
    value: Number(summary[item.key] || 0),
  }));

  let offset = 0;

  return (
    <div className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        {total === 0 ? (
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="16"
          />
        ) : (
          segments.map((segment) => {
            if (segment.value <= 0) return null;

            const length = (segment.value / total) * circumference;

            const circle = (
              <circle
                key={segment.key}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={segment.color}
                strokeWidth="16"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
              />
            );

            offset += length;

            return circle;
          })
        )}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-slate-900">{total}</span>

        <span className="text-[10px] text-sky-600">timesheets</span>
      </div>
    </div>
  );
};

/* ---------- Weekly Timesheet Status ---------- */

const Timesheet = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchWeeklyStatus = async () => {
    try {
      const response = await api.get(TIMESHEET_WEEKLY_STATUS_URL);

      const result = response.data;

      if (!result.success) {
        throw new Error(result.message || "Unable to load timesheet status.");
      }

      setData(result);
      setError("");
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Failed to load timesheet status."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWeeklyStatus();

    return () => {};
  }, []);

  const summary = data?.summary || {};

  const weeks = data?.weeks || [];

  const currentWeek = weeks[weeks.length - 1];

  const getStatusStyle = (status) => {
    return statusConfig[status] || statusConfig["No timesheets"];
  };

  const getWeekCount = (week) => {
    return Number(week.totalTimesheets || 0);
  };

  return (
    <Card
      title="Timesheet status"
      subtitle="Last 8 weeks, and where this week's sheet stands."
      className="h-full"
    >
      {loading ? (
        <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-slate-500">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
          Loading timesheet status...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">{error}</p>

          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchWeeklyStatus();
            }}
            className="mt-3 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* CURRENT WEEK STATUS */}

          <div className="mb-5 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-600">
                  This Week
                </p>

                <h3 className="mt-1 text-sm font-bold text-slate-900">
                  {currentWeek?.weekLabel || "Current Week"}
                </h3>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600">
              <span className="rounded-lg bg-white px-3 py-2">
                Total: <b>{getWeekCount(currentWeek || {})}</b>
              </span>

              <span className="rounded-lg bg-white px-3 py-2">
                Approved: <b>{currentWeek?.counts?.approved || 0}</b>
              </span>

              <span className="rounded-lg bg-white px-3 py-2">
                Pending: <b>{currentWeek?.counts?.pending || 0}</b>
              </span>

              <span className="rounded-lg bg-white px-3 py-2">
                Updated Pending: <b>{currentWeek?.counts?.updatedPending || 0}</b>
              </span>

              <span className="rounded-lg bg-white px-3 py-2">
                Rejected: <b>{currentWeek?.counts?.rejected || 0}</b>
              </span>
            </div>
          </div>

          {/* WEEKLY RECORDS */}

          <div className="mb-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900">
                Weekly Overview
              </h3>

              <span className="text-[10px] text-slate-500">
                {weeks.length} weeks
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {weeks.slice(-4).map((week, index) => {
                const style = getStatusStyle(week.status);

                const isCurrentWeek = week.weekStart === currentWeek?.weekStart;

                return (
                  <div
                    key={week.weekStart || index}
                    className={`rounded-xl border p-3 transition ${
                      isCurrentWeek
                        ? "border-blue-300 ring-1 ring-blue-100"
                        : "border-slate-100"
                    } ${style.bg}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className={`text-[10px] font-bold ${style.text}`}>
                        {week.weekLabel}
                      </p>

                      {isCurrentWeek && (
                        <span className="rounded bg-white/80 px-1.5 py-0.5 text-[8px] font-bold text-blue-700">
                          CURRENT
                        </span>
                      )}
                    </div>

                    <p className={`mt-2 text-xs font-semibold ${style.text}`}>
                      {week.status}
                    </p>

                    <p className="mt-1 text-[10px] text-slate-600">
                      {getWeekCount(week)} timesheet(s)
                    </p>

                    <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[9px] text-slate-600">
                      {(week.counts?.approved || 0) > 0 && (
                        <span>A: {week.counts.approved}</span>
                      )}

                      {(week.counts?.pending || 0) > 0 && (
                        <span>P: {week.counts.pending}</span>
                      )}

                      {(week.counts?.updatedPending || 0) > 0 && (
                        <span>UP: {week.counts.updatedPending}</span>
                      )}

                      {(week.counts?.rejected || 0) > 0 && (
                        <span>R: {week.counts.rejected}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SUMMARY AND DONUT */}

          <div className="border-t border-slate-100 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900">
                Last 8 Weeks Summary
              </h3>

              <span className="text-[10px] text-slate-500">
                {summary.totalTimesheets || 0} total
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <Donut summary={summary} />

              <div className="min-w-[180px] flex-1 space-y-3">
                {summaryItems.map((item) => {
                  const value = Number(summary[item.key] || 0);

                  const percentage =
                    summary.totalTimesheets > 0
                      ? Math.round((value / summary.totalTimesheets) * 100)
                      : 0;

                  return (
                    <div key={item.key}>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <i
                            className="h-2.5 w-2.5 rounded-sm"
                            style={{ backgroundColor: item.color }}
                          />

                          <span className="text-xs text-slate-700">
                            {item.label}
                          </span>
                        </div>

                        <span className="text-xs font-bold text-slate-900">
                          {value}
                        </span>
                      </div>

                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${percentage}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </Card>
  );
};

/* ---------- HR Attendance Requests ---------- */
// এই component শুধু HRSection এর ভেতরে render হয়, তাই এখানে আর role check দরকার নেই

const OPEN_ATTENDANCE_REQUESTS_EVENT = "open-attendance-requests";

const AttendanceRequests = ({ employee }) => {
  const hrName = employee?.name || "HR";
  const [originalEditValues, setOriginalEditValues] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  
  const [editingId, setEditingId] = useState(null);

const [editForm, setEditForm] = useState({
  checkIn: "",
  checkOut: "",
  employeeComment: "",
  hrComment: "",
});

  const fetchRequests = async () => {
  try {
    setLoading(true);
    setError("");

    const response = await api.get("/attendance/attendance-requests");

    const visibleRequests = (response.data?.requests || []).filter(
      (request) => request.isSubmitted !== true
    );

    setRequests(visibleRequests);
  } catch (err) {
    const message =
      err.response?.data?.message || "Failed to load attendance requests.";

    setError(message);
    toast.error(message);
  } finally {
    setLoading(false);
  }
};

  useEffect(() => {
    fetchRequests();
  }, []);

  // Overview section এর "Review" button থেকে এই popup খোলা যাবে
  useEffect(() => {
    const openPopup = () => setIsOpen(true);

    window.addEventListener(OPEN_ATTENDANCE_REQUESTS_EVENT, openPopup);

    return () => {
      window.removeEventListener(OPEN_ATTENDANCE_REQUESTS_EVENT, openPopup);
    };
  }, []);

  /* ---------- Date Format ---------- */

  const formatAttendanceDate = (date) => {
    if (!date) return "N/A";

    return new Date(date).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  };

  /* ---------- Time Format ---------- */

  const formatTime = (value) => {
    if (!value) return "—";

    // ISO date-time
    if (/^\d{4}-\d{2}-\d{2}T/.test(String(value))) {
      return new Date(value).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      });
    }

    return value;
  };

  /* ---------- Convert Time for Input ---------- */

  const toTimeInput = (value) => {
    if (!value) return "";

    const stringValue = String(value);

    if (/^\d{4}-\d{2}-\d{2}T/.test(stringValue)) {
      return new Date(value).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Kolkata",
      });
    }

    const match = stringValue.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);

    if (!match) return "";

    let hours = Number(match[1]);
    const minutes = match[2];
    const period = match[3]?.toUpperCase();

    if (period === "PM" && hours !== 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;

    return `${String(hours).padStart(2, "0")}:${minutes}`;
  };

  /* ---------- Working Duration ---------- */

  const getDuration = (checkIn, checkOut) => {
    if (!checkIn || !checkOut) return "—";

    const getMinutes = (value) => {
      const inputTime = toTimeInput(value);

      if (!inputTime) return null;

      const [hours, minutes] = inputTime.split(":").map(Number);

      return hours * 60 + minutes;
    };

    const start = getMinutes(checkIn);
    const end = getMinutes(checkOut);

    if (start === null || end === null) return "—";

    let duration = end - start;

    // Overnight attendance
    if (duration < 0) duration += 1440;

    const hours = Math.floor(duration / 60);
    const minutes = duration % 60;

    return `${hours} hr ${minutes} min`;
  };

  /* ---------- Status Toggle ---------- */
const handleStatusChange = (request) => {
  const currentStatus =
    request.selectedStatus ?? request.status;

  const newStatus =
    currentStatus === "Done" ? "Pending" : "Done";

  setRequests((prevRequests) =>
    prevRequests.map((item) =>
      item._id === request._id
        ? { ...item, selectedStatus: newStatus }
        : item
    )
  );
};
const hasMeaningfulChange = String(editForm.hrComment || "").trim().length > 0;

/* ---------- Edit Attendance ---------- */
const handleEdit = (request) => {
  const attendance = request.attendance || {};

  const savedComment = String(request.request || "");
  const lines = savedComment.split("\n");

  let employeeComment = "";
  let hrComment = "";

  // Already saved in Employee Name: Comment / HR Name: Comment format
  if (
    lines.length >= 2 &&
    /^[^:\n]+:/.test(lines[0]) &&
    /^[^:\n]+:/.test(lines[1])
  ) {
    employeeComment = lines[0];
    hrComment = lines.slice(1).join("\n").replace(/^[^:\n]+:\s*/, "");
  } else {
    // Original employee comment before HR has replied
    employeeComment = `${request.employeeId?.name || "Employee"}: ${savedComment}`;
  }

  const initialValues = {
    checkIn: toTimeInput(attendance.checkIn),
    checkOut: toTimeInput(attendance.checkOut),
    employeeComment,
    hrComment,
  };

  setEditingId(request._id);
  setEditForm(initialValues);
  setOriginalEditValues((prev) => ({
  ...prev,
  [request._id]: initialValues,
}));
};

const handleEditChange = (e) => {
  const { name, value } = e.target;

  // Employee comment is never editable.
  if (name === "employeeComment") return;

  setEditForm((prev) => ({
    ...prev,
    [name]: value,
  }));
};

const handleSubmit = async (request) => {
  const attendance = request.attendance || {};
  const employeeId = request.employeeId?._id || request.employeeId;
  const attendanceDate = attendance.attendanceDate;
  if (!employeeId || !attendanceDate) {
    toast.error("Employee or attendance date is missing.");
    return;
  }
  try {
    setSavingId(request._id);
    const originalCheckIn = toTimeInput(attendance.checkIn);
    const originalCheckOut = toTimeInput(attendance.checkOut);
    const checkInChanged = editForm.checkIn !== originalCheckIn;
    const checkOutChanged = editForm.checkOut !== originalCheckOut;
const hasHRComment = String(editForm.hrComment || "").trim().length > 0;

if (!checkInChanged && !checkOutChanged && !hasHRComment) {
  toast.error("Please change Check In / Check Out time or enter an HR comment.");
  return;
}
    // Update attendance time only if changed
    if (checkInChanged || checkOutChanged) {
const payload = {
  employeeId,
  date: new Date(attendanceDate).toISOString().slice(0, 10),
};

if (checkInChanged) {
  payload.checkInTime = editForm.checkIn;
}

if (checkOutChanged) {
  payload.checkOutTime = editForm.checkOut;
}

      await api.put(
        "/attendance/update-employee-time",
        payload
      );
    }

    // Meaningful description change হলে তবেই Done
    const response = await api.patch(`/attendance/attendance-request/${request._id}/status`, {
  status: "Done",
  isSubmitted: true,
  request: `${editForm.employeeComment}\n${hrName}: ${editForm.hrComment}`,
});

    if (!response.data?.success) {
      throw new Error(
        response.data?.message || "Failed to submit request."
      );
    }

    setRequests((prev) =>
      prev.filter((item) => item._id !== request._id)
    );

    setEditingId(null);
    setOriginalEditValues({
      checkIn: "",
      checkOut: "",
      request: "",
    });

    toast.success("Attendance request submitted successfully.");
  } catch (error) {
    toast.error(
      error.response?.data?.message ||
        error.message ||
        "Failed to submit attendance request."
    );
  } finally {
    setSavingId(null);
  }
};

  return (
    <>
      {/* Dashboard Button */}

      <div>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#348aaf] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#28799d] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>📋</span>

          {loading
            ? "Loading Attendance Requests..."
            : "Check Attendance Requests"}

          {!loading && (
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
              {requests.length}
            </span>
          )}
        </button>

        {error && (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <p className="text-xs text-rose-600">{error}</p>

            <button
              type="button"
              onClick={fetchRequests}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Try Again
            </button>
          </div>
        )}
      </div>

      {/* Attendance Requests Popup */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-3 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsOpen(false);
              setEditingId(null);
            }
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-2xl">
            {/* Popup Header */}

            <div className="flex shrink-0 items-center justify-between border-b border-gray-200 dark:border-gray-700 px-4 py-4 sm:px-6">
              <div>
                <h2 className="text-base font-bold text-gray-900 dark:text-white sm:text-lg">
                  Attendance Requests
                </h2>

                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Review employee attendance requests and update their status.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setEditingId(null);
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800 text-xl text-gray-600 dark:text-gray-300 transition hover:bg-gray-200 dark:hover:bg-gray-700"
              >
                ×
              </button>
            </div>

            {/* Popup Content */}

            <div className="min-h-0 flex-1 overflow-x-auto overflow-y-auto p-3 sm:p-5">
              {loading ? (
                <div className="py-12 text-center text-sm text-gray-500">
                  Loading attendance requests...
                </div>
              ) : error ? (
                <div className="rounded-xl bg-red-50 p-4 text-sm text-red-600">
                  {error}
                </div>
              ) : requests.length === 0 ? (
                <div className="py-12 text-center text-sm text-gray-500">
                  No attendance requests found.
                </div>
              ) : (
                <div className="min-w-[1200px]">

  {/* Table Header */}
  <div className="sticky top-0 z-20 flex items-center gap-4 w-full px-3 py-4 bg-slate-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 rounded-lg">

    <div className="w-[220px] shrink-0">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Employee
      </p>
    </div>

    <div className="w-[165px] shrink-0">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Attendance Date
      </p>
    </div>

    <div className="w-[120px] shrink-0">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Check In
      </p>
    </div>

    <div className="w-[120px] shrink-0">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Check Out
      </p>
    </div>

    <div className="w-[110px] shrink-0">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Duration
      </p>
    </div>

    <div className="flex-1 min-w-[190px]">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Employee Comment
      </p>
    </div>

    <div className="w-[105px] shrink-0 text-center">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Status
      </p>
    </div>

    <div className="w-10 shrink-0 text-center">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Edit
      </p>
    </div>

    <div className="w-10 shrink-0 text-center">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        Submit
      </p>
    </div>

  </div>

  {requests.map((request) => {
                    const employee = request.employeeId || {};
                    const attendance = request.attendance || {};
                    const isEditing = editingId === request._id;
                    const originalValues = originalEditValues[request._id];
                    const hasChanges = isEditing && originalValues && (editForm.checkIn !== originalValues.checkIn || editForm.checkOut !== originalValues.checkOut || editForm.hrComment !== originalValues.hrComment);
                    const isDone = isEditing
  ? Boolean(
      (originalValues &&
        (editForm.checkIn !== originalValues.checkIn ||
          editForm.checkOut !== originalValues.checkOut)) ||
      hasMeaningfulChange
    )
  : request.status === "Done";

const API_SERVER_URL =
  import.meta.env.MODE === "production"
    ? "https://api.hrms.wsdstech.com"
    : "http://localhost:5003";

const profilePic = employee.profilePic
  ? `${API_SERVER_URL}/uploads/${employee.profilePic}`
  : null;

                    const initials = (employee.name || "NA")
                      .trim()
                      .split(/\s+/)
                      .map((word) => word[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase();

                    return (
                      <div
                        key={request._id}
                        className="flex items-center gap-4 w-full min-h-[110px] px-3 py-5 border-b border-gray-200 dark:border-gray-700"
                      >
                        {/* Employee Profile */}

                        <div className="w-[220px] shrink-0 flex items-center gap-3">
                          <div className="w-11 h-11 shrink-0 rounded-full overflow-hidden bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                            {profilePic ? (
                              <img
                                src={profilePic}
                                alt={employee.name || "Employee"}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-sm font-semibold text-blue-700 dark:text-blue-300">
                                {initials}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">
                              {employee.name || "N/A"}
                            </p>

                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              {employee.employeeId || employee.empId || "N/A"}
                            </p>
                          </div>
                        </div>

                        {/* Attendance Date */}

                        <div className="w-[165px] shrink-0">
                          <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap">
                            {formatAttendanceDate(request.attendanceDate)}
                          </p>
                        </div>

                        {/* Check In */}
                        
                        <div className="w-[120px] shrink-0">
                          {isEditing ? (
                            <input
                              type="time"
                              name="checkIn"
                              value={editForm.checkIn}
                              onChange={handleEditChange}
                              className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                            />
                          ) : (
                            <span className="inline-flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 whitespace-nowrap">
                              ↪ {formatTime(attendance.checkIn)}
                            </span>
                          )}
                        </div>

                        {/* Check Out */}

                        <div className="w-[120px] shrink-0">
                          {isEditing ? (
                            <input
                              type="time"
                              name="checkOut"
                              value={editForm.checkOut}
                              onChange={handleEditChange}
                              className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500"
                            />
                          ) : (
                            <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 whitespace-nowrap">
                              ↪ {formatTime(attendance.checkOut)}
                            </span>
                          )}
                        </div>

                        {/* Duration */}

                        <div className="w-[110px] shrink-0">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap">
                            ◷{" "}
                            {getDuration(
                              isEditing ? editForm.checkIn : attendance.checkIn,
                              isEditing ? editForm.checkOut : attendance.checkOut
                            )}
                          </span>
                        </div>

                        {/* Employee Comment */}

                        <div className="flex-1 min-w-[190px]">
{isEditing ? (
  <textarea
    value={`${editForm.employeeComment}\n${hrName}: ${editForm.hrComment}`}
    onChange={(e) => {
      const prefix = `${editForm.employeeComment}\n${hrName}: `;
      const value = e.target.value;
      // Fixed employee line and HR name cannot be changed.
      if (!value.startsWith(prefix)) {
        return;
      }

      setEditForm((prev) => ({
        ...prev,
        hrComment: value.slice(prefix.length),
      }));
    }}
    onClick={(e) => {
      const prefixLength = `${editForm.employeeComment}\n${hrName}: `.length;

      if (e.target.selectionStart < prefixLength) {
        e.target.setSelectionRange(
          prefixLength,
          prefixLength
        );
      }
    }}
    onKeyDown={(e) => {
      const prefixLength =
        `${editForm.employeeComment}\n${hrName}: `.length;

      const start = e.currentTarget.selectionStart;
      const end = e.currentTarget.selectionEnd;

      // Prevent editing or deleting the fixed text.
      if (
        (e.key === "Backspace" && start <= prefixLength) ||
        (e.key === "Delete" && start < prefixLength) ||
        (start < prefixLength && end > start)
      ) {
        e.preventDefault();

        e.currentTarget.setSelectionRange(
          prefixLength,
          prefixLength
        );
      }
    }}
    onFocus={(e) => {
      const prefixLength =
        `${editForm.employeeComment}\n${hrName}: `.length;

      e.target.setSelectionRange(
        prefixLength,
        prefixLength
      );
    }}
    rows={3}
    className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
  />
) : (
  <p className="whitespace-pre-wrap break-words text-sm text-gray-700 dark:text-gray-300">
    {request.request || "—"}
  </p>
)}
                        </div>
{/* Status Display Only */}

<div className="w-[105px] shrink-0 flex justify-center">
  <div
    role="status"
    className={`relative inline-flex h-7 w-[90px] items-center rounded-full px-2 ${
      isDone
        ? "bg-green-500"
        : "bg-gray-400 dark:bg-gray-600"
    }`}
  >
    <span
      className={`absolute text-[11px] font-semibold text-white ${
        isDone ? "left-2" : "right-2"
      }`}
    >
      {isDone ? "Done" : "Pending"}
    </span>

    <span
      className={`absolute h-5 w-5 rounded-full bg-white shadow ${
        isDone ? "right-1" : "left-1"
      }`}
    />
  </div>
</div>

                        {/* Edit Button */}

                        <div className="w-10 shrink-0 flex justify-center">
                          <button
                            type="button"
                            onClick={() =>
                              isEditing
                                ? setEditingId(null)
                                : handleEdit(request)
                            }
                            title={isEditing ? "Cancel Edit" : "Edit Attendance"}
                            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                              isEditing
                                ? "border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                                : "border-blue-200 text-blue-600 hover:bg-blue-50"
                            }`}
                          >
                            {isEditing ? (
                              <span className="text-lg">×</span>
                            ) : (
                              <Pencil size={19} />
                            )}
                          </button>
                        </div>

{/* Submit Button */}
<div className="w-10 shrink-0 flex justify-center">
  <button
    type="button"
    title="Submit"
    onClick={() => handleSubmit(request)}
    disabled={savingId === request._id || !isDone}
    className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 border border-blue-200 transition hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed"
  >
    {savingId === request._id ? (
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
    ) : (
      <Send size={18} />
    )}
  </button>
</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Popup Footer */}

            <div className="flex shrink-0 justify-end border-t border-gray-200 dark:border-gray-700 px-4 py-3 sm:px-6">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setEditingId(null);
                }}
                className="rounded-lg bg-gray-100 dark:bg-gray-800 px-5 py-2 text-xs font-semibold text-gray-700 dark:text-gray-300 transition hover:bg-gray-200 dark:hover:bg-gray-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/* ---------- HR Team Overview (HR only) ---------- */

/*
  এখানকার সব data এখন SAMPLE data।
  Backend API ready হলে শুধু নিচের constants / HR_OVERVIEW_PCT replace করলেই হবে,
  UI এ আর কিছু বদলাতে হবে না।
*/
const HR_TEAM_STATS = {
  inToday: 0,
  total: 0,
  checkedInLate: null,
  onApprovedLeave: 0,
  absentNoLeave: 0,
  waitingForReview: 0,
};

const HR_DEPARTMENTS_TODAY = [
  { name: "Engineering", pct: 100 },
  { name: "Sales", pct: 33 },
  { name: "Design", pct: 100 },
  { name: "Finance", pct: 50 },
  { name: "People Ops", pct: 100 },
  { name: "Support", pct: 67 },
];

const HR_COMPANY_HOLIDAYS = [
  { date: "2026-12-11", name: "Founders' Day", type: "Company" },
  { date: "2026-12-24", name: "Year-end shutdown", type: "Company" },
];

const HR_AWAY_THIS_WEEK = [
  {
    name: "Rohan Gupta",
    detail: "Annual leave",
    range: "30 Nov to 04 Dec",
    tag: "On leave",
  },
  {
    name: "Nikhil Verma",
    detail: "Sick leave",
    range: "30 Nov to 04 Dec",
    tag: "On leave",
  },
];

const DASHBOARD_PENDING_COUNTS_URL =
  "/dashboard/pending-request-counts";


// Sample: প্রতিদিনের team attendance % (দিন নম্বর থেকে stable একটা মান)
const HR_OVERVIEW_PCT = (day) => 62 + ((day * 37) % 31);

const pad2 = (n) => String(n).padStart(2, "0");

const toDateKey = (year, month, day) =>
  `${year}-${pad2(month + 1)}-${pad2(day)}`;

const HRStatCard = ({ value, label, highlight = false }) => (
  <div
    className={`rounded-2xl px-5 py-4 ${
      highlight
        ? "bg-indigo-600 text-white shadow-md shadow-indigo-200"
        : "bg-white border border-slate-200 text-slate-900"
    }`}
  >
    <div className="text-2xl font-bold leading-none">{value}</div>
    <div
      className={`mt-2 text-xs ${
        highlight ? "text-indigo-100" : "text-slate-500"
      }`}
    >
      {label}
    </div>
  </div>
);


const HRAttendanceHeatmap = () => {
  const [viewDate, setViewDate] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });

  const [dailyAttendance, setDailyAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [retryCount, setRetryCount] = useState(0);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  useEffect(() => {
    let active = true;

    const fetchMonthlyAttendance = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get(
          "/attendance/monthly-daily-percentage",
          {
            params: {
              month: month + 1,
              year,
            },
          }
        );

        if (!response.data?.success) {
          throw new Error(
            response.data?.message || "Failed to load monthly attendance."
          );
        }

        if (active) {
          setDailyAttendance(response.data.dailyAttendance || []);
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load monthly attendance."
          );
          setDailyAttendance([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchMonthlyAttendance();

    return () => {
      active = false;
    };
  }, [month, year, retryCount]);

  const monthName = viewDate.toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });

  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Monday-first calendar
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;

  const attendanceMap = new Map(
    dailyAttendance.map((item) => [item.date, item])
  );

  const today = new Date();

  const todayKey = toDateKey(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const cells = [
    ...Array(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const previousMonth = () => {
    setViewDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
    );
  };

  const nextMonth = () => {
    setViewDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
    );
  };

  return (
    <div>
      {/* Header + Month Navigation */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-900">
          {monthName} attendance by day
        </h2>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={previousMonth}
            disabled={loading}
            title="Previous month"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            &lt;
          </button>

          <button
            type="button"
            onClick={nextMonth}
            disabled={loading}
            title="Next month"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            &gt;
          </button>
        </div>
      </div>

      {/* Weekdays */}
      <div className="mb-2 grid grid-cols-7 gap-2 text-center text-[11px] font-medium text-slate-500">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
          <div key={day}>{day}</div>
        ))}
      </div>

      {loading ? (
        <div className="flex min-h-[180px] items-center justify-center text-sm text-slate-500">
          Loading attendance...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-center">
          <p className="text-sm text-red-600">{error}</p>

          <button
            type="button"
            onClick={() => setRetryCount((prev) => prev + 1)}
            className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
          >
            Try Again
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 gap-2">
            {cells.map((day, index) => {
              if (!day) {
                return (
                  <div key={`empty-${index}`} className="h-14" />
                );
              }

              const date = toDateKey(year, month, day);
              const record = attendanceMap.get(date);

              const isFuture = date > todayKey;

              const dayType = record?.dayType || "Working Day";

              const isHoliday = dayType === "Holiday";
              const isSunday = dayType === "Sunday";

              // Holiday এবং Sunday API থেকে আসবে
              if (isHoliday || isSunday || isFuture) {
                const label = isHoliday
                  ? record?.holidayName || "Holiday"
                  : isSunday
                    ? "Sunday"
                    : "Upcoming";

                return (
                  <div
                    key={day}
                    title={`${date} - ${label}`}
                    className={`flex h-14 flex-col justify-between rounded-lg border border-dashed p-1.5 text-[11px] ${
                      isHoliday
                        ? "border-rose-300 bg-rose-50 text-rose-600"
                        : "border-slate-300 bg-slate-50 text-slate-400"
                    }`}
                  >
                    <span className="font-medium">{day}</span>

                    <span className="truncate text-right text-[9px]">
                      {isHoliday
                        ? "Holiday"
                        : isSunday
                          ? "Sunday"
                          : "Upcoming"}
                    </span>
                  </div>
                );
              }

              const percentage = Number(
                record?.attendancePercentage ?? 0
              );

              const displayValue =
                record?.displayValue || `${percentage}%`;

              const alpha = Math.min(
                1,
                0.45 + (percentage / 100) * 0.55
              );

              return (
                <div
                  key={day}
                  title={`${date}: ${record?.presentEmployees ?? 0} of ${
                    record?.totalEmployees ?? 0
                  } employees present (${displayValue})`}
                  className="flex h-14 flex-col justify-between rounded-lg p-1.5 text-white"
                  style={{
                    backgroundColor: `rgba(79, 70, 229, ${alpha})`,
                  }}
                >
                  <span className="text-[11px] font-medium leading-none">
                    {day}
                  </span>

                  <span className="text-right text-[11px] leading-none">
                    {displayValue}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="mt-3 text-[11px] text-slate-500">
            Daily attendance percentage is based on active employees.
            Sundays and holidays are shown separately.
          </p>
        </>
      )}
    </div>
  );
};

const HRNeedsDecision = ({ employee }) => {
  const [counts, setCounts] = useState({
    timesheet: 0,
    leave: 0,
    attendance: 0,
  });
  const { employeeId } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  const companyId =
    employee?.companyId?._id ||
    employee?.companyId ||
    "";

  useEffect(() => {
    let active = true;

    const fetchPendingCounts = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get(
          DASHBOARD_PENDING_COUNTS_URL
        );

        if (!response.data?.success) {
          throw new Error(
            response.data?.message ||
              "Failed to load pending request counts."
          );
        }

        if (active) {
          setCounts({
            timesheet: Number(
              response.data.counts?.timesheet || 0
            ),
            leave: Number(
              response.data.counts?.leave || 0
            ),
            attendance: Number(
              response.data.counts?.attendance || 0
            ),
          });
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load pending requests."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchPendingCounts();

    return () => {
      active = false;
    };
  }, [retryCount]);

  const decisions = [
    {
      key: "timesheet",
      label: "timesheets pending",
      count: counts.timesheet,
      link: `/employee/${employeeId}/all-employees-timesheet-reports`,
    },
    {
      key: "leave",
      label: "leave requests pending",
      count: counts.leave,
      link: `/employee/${employeeId}/all-employee-leave-reports`,
    },
    {
      key: "attendance",
      label: "profile and attendance update requests",
      count: counts.attendance,
      link: `/employee/${employeeId}/update-profile-requests`,
    },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-900 mb-2">
        Needs a decision
      </h2>

      {error ? (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
          <p className="text-xs text-rose-600">{error}</p>

          <button
            type="button"
            onClick={() => setRetryCount((prev) => prev + 1)}
            className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div
  id="waiting-review-decisions"
  className="divide-y divide-slate-100"
>
          {decisions.map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 py-3"
            >
              <span className="text-sm text-slate-700">
                <span className="font-bold text-slate-900">
                  {loading ? "..." : item.count}
                </span>{" "}
                {item.label}
              </span>

              <a
                href={item.link}
                className="shrink-0 text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
              >
                View Details →
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const HRDepartmentToday = () => {
  const [departments, setDepartments] = useState([]);
  const [summary, setSummary] = useState({
    totalEmployees: 0,
    totalPresentEmployees: 0,
    totalAbsentEmployees: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    const fetchDepartmentAttendance = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get(
          "/attendance/today-department-percentage"
        );

        if (!response.data?.success) {
          throw new Error(
            response.data?.message ||
              "Failed to load department attendance."
          );
        }

        if (active) {
          setDepartments(response.data.departments || []);

          setSummary({
            totalEmployees: response.data.totalEmployees || 0,
            totalPresentEmployees:
              response.data.totalPresentEmployees || 0,
            totalAbsentEmployees:
              response.data.totalAbsentEmployees || 0,
          });
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load department attendance."
          );
          setDepartments([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchDepartmentAttendance();

    return () => {
      active = false;
    };
  }, [retryCount]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-sm font-bold text-slate-900">
        Today by department
      </h2>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">
          Loading department attendance...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-center">
          <p className="text-sm text-red-600">{error}</p>

          <button
            type="button"
            onClick={() => setRetryCount((prev) => prev + 1)}
            className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
          >
            Try Again
          </button>
        </div>
      ) : (
        <>
          {/* Overall Attendance */}
          <div className="mb-5 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3">
            <div>
              <p className="text-lg font-bold text-slate-900">
                {summary.totalEmployees}
              </p>
              <p className="text-[10px] text-slate-500">
                Total
              </p>
            </div>

            <div>
              <p className="text-lg font-bold text-emerald-600">
                {summary.totalPresentEmployees}
              </p>
              <p className="text-[10px] text-slate-500">
                Present
              </p>
            </div>

            <div>
              <p className="text-lg font-bold text-rose-600">
                {summary.totalAbsentEmployees}
              </p>
              <p className="text-[10px] text-slate-500">
                Absent
              </p>
            </div>
          </div>

          {/* Department-wise Attendance */}
          {departments.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No department attendance data found.
            </p>
          ) : (
            <div className="space-y-4">
              {departments.map((dept) => {
                const percentage = Number(
                  dept.attendancePercentage ?? 0
                );

                return (
                  <div key={dept.departmentId || "no-department"}>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-xs font-medium text-slate-700">
                        {dept.departmentName}
                      </span>

                      <span className="shrink-0 text-xs font-semibold text-slate-600">
                        {dept.displayValue || `${percentage}%`}
                      </span>
                    </div>

                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, percentage)
                          )}%`,
                        }}
                      />
                    </div>

                    <p className="mt-1 text-[10px] text-slate-400">
                      {dept.presentEmployees} present /{" "}
                      {dept.totalEmployees} total
                      {" · "}
                      {dept.absentEmployees} absent
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const HRNextHolidays = () => {
  const [companyHolidays, setCompanyHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const fetchCompanyHolidays = async () => {
      try {
        const response = await api.get("/holidays/employee/all");

        if (!response.data?.success) {
          throw new Error(
            response.data?.message || "Unable to load holidays."
          );
        }

        if (active) {
          setCompanyHolidays(
            Array.isArray(response.data.holidays)
              ? response.data.holidays
              : []
          );
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load holidays."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchCompanyHolidays();

    return () => {
      active = false;
    };
  }, []);

  const todayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  // Only controller/API holidays.
  // No static government holidays or sample data.
  const upcomingHolidays = companyHolidays
    .filter((holiday) => {
      const date = holiday.date
        ? String(holiday.date).slice(0, 10)
        : "";

      return date && date >= todayKey;
    })
    .sort((a, b) =>
      String(a.date).slice(0, 10).localeCompare(
        String(b.date).slice(0, 10)
      )
    )
    .slice(0, 3);

  const formatHolidayDate = (date) => {
    if (!date) return "—";

    const dateKey = String(date).slice(0, 10);

    return new Date(`${dateKey}T00:00:00Z`).toLocaleDateString(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }
    );
  };

  return (
    <Card
      title="Next holidays"
      subtitle="Upcoming company holidays."
    >
      {loading ? (
        <div className="py-8 text-center text-sm text-slate-500">
          Loading holidays...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </div>
      ) : upcomingHolidays.length === 0 ? (
        <div className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
          No upcoming holidays found.
        </div>
      ) : (
        <div className="space-y-3">
          {upcomingHolidays.map((holiday) => (
            <div
              key={holiday._id}
              className="flex items-center gap-3 rounded-xl bg-slate-50 p-3"
            >
              <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                <span className="text-sm font-bold leading-none">
                  {String(holiday.date).slice(8, 10)}
                </span>

                <span className="mt-1 text-[9px] font-semibold">
                  {new Date(
                    `${String(holiday.date).slice(0, 10)}T00:00:00Z`
                  ).toLocaleString("en-IN", {
                    month: "short",
                    timeZone: "UTC",
                  })}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-800">
                  {holiday.name || holiday.holidayName || "Holiday"}
                </p>

                <p className="mt-1 text-[10px] text-slate-500">
                  {formatHolidayDate(holiday.date)}
                </p>
              </div>

              <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-1 text-[9px] font-semibold text-indigo-700">
                {holiday.type || holiday.holidayType || "Company"}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};


const HRAwayThisWeek = () => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const fetchApprovedLeaves = async () => {
      try {
        const response = await api.get("/leaves/all-employee-leaves");

        if (!response.data?.success) {
          throw new Error(
            response.data?.message || "Unable to load employee leaves."
          );
        }

        if (active) {
          setRequests(
            Array.isArray(response.data.requests)
              ? response.data.requests
              : []
          );
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load employee leaves."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchApprovedLeaves();

    return () => {
      active = false;
    };
  }, []);

  // Current week: Monday to Sunday (India local date)
  const today = new Date();

  const todayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(today);

  const [year, month, day] = todayKey.split("-").map(Number);

  const todayDate = new Date(Date.UTC(year, month - 1, day));

  const dayOfWeek = todayDate.getUTCDay();

  const monday = new Date(todayDate);
  monday.setUTCDate(
    monday.getUTCDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1)
  );

  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);

  const toDateKey = (date) => {
    return date.toISOString().slice(0, 10);
  };

  const weekStart = toDateKey(monday);
  const weekEnd = toDateKey(sunday);

  const formatLeaveDate = (date) => {
    const parsedDate = new Date(`${date}T00:00:00Z`);

    return parsedDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      timeZone: "UTC",
    });
  };

  const formatDateRange = (dates) => {
    if (!dates.length) return "—";

    const firstDate = dates[0];
    const lastDate = dates[dates.length - 1];

    if (firstDate === lastDate) {
      return formatLeaveDate(firstDate);
    }

    return `${formatLeaveDate(firstDate)} - ${formatLeaveDate(lastDate)}`;
  };

  // Only approved leaves that overlap the current week
  const awayEmployees = requests
    .filter((request) => request.status === "Approved")
    .map((request) => {
      const employee = request.employeeId;

      if (!employee) return null;

      const leaveDates = Array.isArray(request.leaveDates)
        ? request.leaveDates
        : [];

      const dates = leaveDates
        .map((item) => {
          const value =
            typeof item === "string" ? item : item?.date;

          return value ? String(value).slice(0, 10) : null;
        })
        .filter(
          (date) => date && date >= weekStart && date <= weekEnd
        )
        .sort();

      if (dates.length === 0) return null;

      return {
        id: request._id,
        name: employee.name || "Employee",
        employeeId: employee.empId || "",
        leaveType:
          request.leaveType ||
          (request.isUnpaidLeave ? "Unpaid Leave" : "Leave"),
        range: formatDateRange(dates),
        dates,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.dates[0].localeCompare(b.dates[0]));

  return (
    <Card
      title="Away this week"
      subtitle={`Approved employee leaves · ${formatLeaveDate(
        weekStart
      )} - ${formatLeaveDate(weekEnd)}`}
    >
      {loading ? (
        <div className="py-8 text-center text-sm text-slate-500">
          Loading employee leaves...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </div>
      ) : awayEmployees.length === 0 ? (
        <div className="rounded-xl bg-emerald-50 p-5 text-center text-sm text-emerald-700">
          No employees are on approved leave this week.
        </div>
      ) : (
        <div className="space-y-3">
          {awayEmployees.map((employee) => (
            <div
              key={employee.id}
              className="flex items-center gap-3 rounded-xl bg-slate-50 p-3"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-700">
                {employee.name
                  .split(" ")
                  .filter(Boolean)
                  .map((word) => word[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-800">
                  {employee.name}
                </p>

                <p className="mt-1 text-[10px] text-slate-500">
                  {employee.leaveType}
                </p>

                <p className="mt-1 text-[10px] text-slate-600">
                  {employee.range}
                </p>
              </div>

              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[9px] font-semibold text-amber-700">
                On leave
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};


const HRTeamOverview = ({ employee }) => {
  const [stats, setStats] = useState(HR_TEAM_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [modalType, setModalType] = useState("");
  const [detailLists, setDetailLists] = useState({
    inToday: [],
    checkedInLate: [],
    onApprovedLeave: [],
    absentNoLeave: [],
    waitingForReview: [],
  });

  // Current IST date
  const getISTDateKey = () => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());

    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;

    return `${year}-${month}-${day}`;
  };

  // Current IST minutes
  const getISTMinutes = () => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());

    const hour = Number(parts.find((p) => p.type === "hour")?.value);
    const minute = Number(parts.find((p) => p.type === "minute")?.value);

    return hour * 60 + minute;
  };

  // Format check-in time
  const formatCheckIn = (value) => {
    if (!value) return "—";

    // Handle time-only values such as "10:45"
    if (typeof value === "string" && /^\d{1,2}:\d{2}/.test(value)) {
      return value;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return String(value);

    return date.toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  useEffect(() => {
    let active = true;

    const fetchTeamStats = async () => {
      try {
        setLoading(true);
        setError("");

        const [attendanceRes, leaveRes, pendingRes] =
          await Promise.all([
            api.get("/attendance/today-department-percentage"),
            api.get("/leaves/all-employee-leaves"),
            api.get("/dashboard/pending-request-counts"),
          ]);

        if (
          !attendanceRes.data?.success ||
          !leaveRes.data?.success ||
          !pendingRes.data?.success
        ) {
          throw new Error("Unable to load HR dashboard statistics.");
        }

        const attendanceData = attendanceRes.data;

        const leaveRequests = Array.isArray(leaveRes.data.requests)
          ? leaveRes.data.requests
          : [];

        const pendingCounts = pendingRes.data.counts || {};

        const todayKey = getISTDateKey();

        // Approved leaves active today
        const todayApprovedLeaves = leaveRequests.filter((request) => {
          if (request.status !== "Approved") return false;

          const leaveDates = Array.isArray(request.leaveDates)
            ? request.leaveDates
            : [];

          return leaveDates.some((item) => {
            const date =
              typeof item === "string" ? item : item?.date;

            return date && String(date).slice(0, 10) === todayKey;
          });
        });

        // Unique employees on approved leave
        const leaveEmployeeMap = new Map();

        todayApprovedLeaves.forEach((request) => {
          const employeeData = request.employeeId;
          const employeeId =
            employeeData?._id || employeeData;

          if (!employeeId) return;

          const id = String(employeeId);

          if (!leaveEmployeeMap.has(id)) {
            leaveEmployeeMap.set(id, {
              _id: id,
              name:
                employeeData?.name ||
                request.employeeName ||
                "Unknown Employee",
              empId: employeeData?.empId || "",
              leaveType:
                request.leaveType?.name ||
                request.leaveType ||
                request.leaveName ||
                "Approved Leave",
            });
          }
        });

        const approvedLeaveEmployees = [
          ...leaveEmployeeMap.values(),
        ];

        const leaveEmployeeIds = new Set(
          approvedLeaveEmployees.map((item) => String(item._id))
        );

        // Attendance employee lists from backend
        const checkedInEmployees = Array.isArray(
          attendanceData.checkedInEmployees
        )
          ? attendanceData.checkedInEmployees
          : [];

        const lateEmployees = Array.isArray(
          attendanceData.lateEmployees
        )
          ? attendanceData.lateEmployees
          : [];

        const activeEmployees = Array.isArray(
          attendanceData.activeEmployees
        )
          ? attendanceData.activeEmployees
          : [];

        const presentEmployeeIds = new Set(
          checkedInEmployees.map((item) => String(item._id))
        );

        // Absent employees: after 12 PM only
        const isAfterNoon = getISTMinutes() >= 10 * 60 + 15

        const absentEmployees = isAfterNoon
          ? activeEmployees.filter((item) => {
              const id = String(item._id);

              return (
                !presentEmployeeIds.has(id) &&
                !leaveEmployeeIds.has(id)
              );
            })
          : [];

        const total = Number(attendanceData.totalEmployees || 0);
        const inToday = Number(
          attendanceData.totalPresentEmployees || 0
        );

        const onApprovedLeave = leaveEmployeeIds.size;

        const absentNoLeave = absentEmployees.length;

        const checkedInLate =
          attendanceData.totalLateEmployees != null
            ? Number(attendanceData.totalLateEmployees)
            : lateEmployees.length;

        const waitingForReview =
          Number(pendingCounts.timesheet || 0) +
          Number(pendingCounts.leave || 0) +
          Number(pendingCounts.attendance || 0);

        if (active) {
          setStats({
            inToday,
            total,
            checkedInLate,
            onApprovedLeave,
            absentNoLeave,
            waitingForReview,
          });

          setDetailLists({
            inToday: checkedInEmployees,
            checkedInLate: lateEmployees,
            onApprovedLeave: approvedLeaveEmployees,
            absentNoLeave: absentEmployees,
            waitingForReview: [
              {
                name: "Pending Timesheets",
                count: Number(pendingCounts.timesheet || 0),
              },
              {
                name: "Pending Leave Requests",
                count: Number(pendingCounts.leave || 0),
              },
              {
                name: "Pending Attendance Requests",
                count: Number(pendingCounts.attendance || 0),
              },
            ],
          });
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Failed to load team statistics."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchTeamStats();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const s = stats;

  const modalTitles = {
    inToday: "Employees Checked In Today",
    checkedInLate: "Employees Checked In Late",
    onApprovedLeave: "Employees on Approved Leave",
    absentNoLeave: "Employees Absent Without Leave",
    waitingForReview: "Pending Items for Review",
  };

  const openDetails = (type) => {
    if (loading) return;
    setModalType(type);
  };

  const closeModal = () => setModalType("");

  const modalItems = detailLists[modalType] || [];

  return (
    <div className="space-y-5 min-w-0">

      {/* Top stat cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">

        <div
          role="button"
          tabIndex={0}
          onClick={() => openDetails("inToday")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openDetails("inToday");
            }
          }}
          className="cursor-pointer rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <HRStatCard
            highlight
            value={loading ? "..." : `${s.inToday} of ${s.total}`}
            label="in today"
          />
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => openDetails("checkedInLate")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openDetails("checkedInLate");
            }
          }}
          className="cursor-pointer rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <HRStatCard
            value={loading ? "..." : s.checkedInLate}
            label="checked in late"
          />
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => openDetails("onApprovedLeave")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openDetails("onApprovedLeave");
            }
          }}
          className="cursor-pointer rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <HRStatCard
            value={loading ? "..." : s.onApprovedLeave}
            label="on approved leave"
          />
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => openDetails("absentNoLeave")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openDetails("absentNoLeave");
            }
          }}
          className="cursor-pointer rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <HRStatCard
            value={loading ? "..." : s.absentNoLeave}
            label="absent, no leave"
          />
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => {
  document
    .getElementById("waiting-review-decisions")
    ?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
}}
onKeyDown={(e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();

    document
      .getElementById("waiting-review-decisions")
      ?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }
}}
          className="cursor-pointer rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <HRStatCard
            value={loading ? "..." : s.waitingForReview}
            label="waiting for your review"
          />
        </div>

      </div>

      {/* Error */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
          <p className="text-xs text-rose-700">{error}</p>

          <button
            type="button"
            onClick={() => setRefreshKey((prev) => prev + 1)}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Details Modal */}
      {modalType && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4"
          onClick={closeModal}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  {modalTitles[modalType]}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {modalItems.length} {modalItems.length === 1 ? "record" : "records"}
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal content */}
            <div className="overflow-y-auto p-5">
              {modalItems.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    No records found.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {modalItems.map((item, index) => (
                    <div
                      key={item._id || `${modalType}-${index}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-800">
                          {item.name || "Unknown Employee"}
                        </p>

                        {item.empId && (
                          <p className="mt-1 text-xs text-slate-500">
                            Employee ID: {item.empId}
                          </p>
                        )}

                        {item.checkIn && (
                          <p className="mt-1 text-xs text-slate-500">
                            Check-in: {formatCheckIn(item.checkIn)}
                          </p>
                        )}

                        {item.leaveType && (
                          <p className="mt-1 text-xs text-slate-500">
                            Leave: {item.leaveType}
                          </p>
                        )}
                      </div>

                      {modalType === "waitingForReview" && (
                        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                          {item.count} pending
                        </span>
                      )}

                      {modalType === "checkedInLate" && (
                        <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                          Late
                        </span>
                      )}

                      {modalType === "inToday" && (
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                          Present
                        </span>
                      )}

                      {modalType === "onApprovedLeave" && (
                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                          Approved
                        </span>
                      )}

                      {modalType === "absentNoLeave" && (
                        <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                          Absent
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal footer */}
            <div className="flex justify-end border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main grid */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-5 min-w-0">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <HRAttendanceHeatmap />
          </div>

          <HRNeedsDecision employee={employee} />
        </div>

        <div className="space-y-5 min-w-0">
          <HRDepartmentToday />
          <HRNextHolidays />
          <HRAwayThisWeek />
        </div>
      </div>
    </div>
  );
};


/* ---------- Role helpers ---------- */

// এই role গুলো HR section দেখবে, বাকি সবাই Employee section দেখবে
const HR_ROLES = ["hr", "head recruiter"];

const getRoleName = (employee) =>
  (
    employee?.roleId?.roleName ||
    employee?.roleName ||
    employee?.role?.roleName ||
    employee?.role?.name ||
    ""
  )
    .toString()
    .trim()
    .toLowerCase();

/* ---------- HR / Head Recruiter section ---------- */
// Header + Attendance Requests popup button + নতুন HR Team Overview
const HRSection = ({ employee }) => {
  return (
    <div className="space-y-5 min-w-0">
      <Header employee={employee} />

      <AttendanceRequests employee={employee} />

      <HRTeamOverview employee={employee} />
    </div>
  );
};

/* ---------- Normal Employee section ---------- */
const EmployeeSection = ({ employee }) => {
  return (
    <div className="space-y-5 min-w-0">
      <Header employee={employee} />

      <div className="grid min-w-0 gap-5 lg:grid-cols-[1.45fr_1fr]">
        <Progress />
        <Calendar />
      </div>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[1fr_1.6fr]">
        <UnderEight />
        <Timesheet />
      </div>
    </div>
  );
};

/* ---------- Page ---------- */
const EmployeeDashboard = () => {
  const [employee, setEmployee] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  // Profile একবারই load হয়, তারপর role দেখে section ঠিক হয়
  useEffect(() => {
    let active = true;

    const fetchEmployeeProfile = async () => {
      try {
        const response = await api.get(EMPLOYEE_PROFILE_URL);

        if (!response.data.success) {
          throw new Error(
            response.data.message || "Unable to load employee profile."
          );
        }

        if (active) {
          setEmployee(response.data.employee);
        }
      } catch (error) {
        console.error(
          "Employee Profile Error:",
          error.response?.data || error.message
        );
      } finally {
        if (active) setProfileLoading(false);
      }
    };

    fetchEmployeeProfile();

    return () => {
      active = false;
    };
  }, []);

  // Role জানার আগে শুধু loading header দেখাবে
  if (profileLoading) {
    return (
      <div className="space-y-5 min-w-0">
        <HeaderSkeleton />
      </div>
    );
  }

  const isHR = HR_ROLES.includes(getRoleName(employee));

  return isHR ? (
    <HRSection employee={employee} />
  ) : (
    <EmployeeSection employee={employee} />
  );
};

export default EmployeeDashboard;