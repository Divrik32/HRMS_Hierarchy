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
  Building2,
  Pencil,
  X,
  Save,
  Download,
  Clock,
  Filter,
  CalendarCheck,
  CalendarX,
} from "lucide-react";
import { toast } from "react-toastify";
import api from "../../api/axios";
import PeopleMultiSelect from "./PeopleMultiSelect"; // adjust path if you put it elsewhere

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

const getCurrentMonth = () => {
  const [year, month] = getTodayDate().split("-");
  return { month: Number(month), year: Number(year) };
};

// Current IST time in minutes from midnight
const getNowMinutes = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  return (
    Number(parts.find((p) => p.type === "hour")?.value) * 60 +
    Number(parts.find((p) => p.type === "minute")?.value)
  );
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

const getTimeInputValue = (date) => {
  if (!date) return "";

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(date));

  const hour = parts.find((part) => part.type === "hour")?.value;
  const minute = parts.find((part) => part.type === "minute")?.value;

  return hour && minute ? `${hour}:${minute}` : "";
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

const getMonthDateKeys = (month, year) => {
  if (!month || !year) return [];
  const totalDays = new Date(Number(year), Number(month), 0).getDate();
  return Array.from(
    { length: totalDays },
    (_, index) =>
      `${year}-${String(month).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`
  );
};

const getMonthLabel = (dateKey) =>
  new Date(`${dateKey}T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const getDayNumber = (dateKey) => Number(dateKey.slice(8, 10));

const getWeekdayLabel = (dateKey) =>
  new Date(`${dateKey}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    timeZone: "UTC",
  });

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

const getEmployeeName = (employee) => employee?.name || "Unknown employee";
const getEmployeeId = (employee) => employee?.empId || "—";

const getEmployeeMongoId = (employee) => {
  if (!employee) return "";
  if (typeof employee === "string") return employee;
  return employee._id || employee.id || "";
};

const getCheckInMinutes = (checkIn) => {
  if (!checkIn) return null;

  if (typeof checkIn === "string") {
    const timeMatch = checkIn.match(/^(\d{1,2}):(\d{2})/);
    if (timeMatch) return Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
  }

  const date = new Date(checkIn);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  return (
    Number(parts.find((part) => part.type === "hour")?.value) * 60 +
    Number(parts.find((part) => part.type === "minute")?.value)
  );
};

// =========================================
// STATUS CONFIG
// Rules:
//   Sunday / Company Holiday (no check-in)  -> Sunday / Company Holiday
//   Approved leave (no check-in)            -> Planned Leave
//   No check-in, past date                  -> Unplanned Leave / Absent
//   No check-in, today, after 12:00 PM      -> Unplanned Leave / Absent
//   No check-in, today, before 12:00 PM     -> Not Checked In
//   Check-in up to 10:30 AM                 -> On Time
//   Check-in after 10:30 AM (even after 12) -> Late
// =========================================

const ON_TIME_LIMIT_MINUTES = 10 * 60 + 15; // 10:15 AM
const ABSENT_CUTOFF_MINUTES = 10 * 60 + 15; // 10:15 AM

const STATUS_OPTIONS = [
  "On Time",
  "Late",
  "Planned Leave",
  "Unplanned Leave / Absent",
  // "Not Checked In",
  // "Sunday",
  // "Company Holiday",
];

const getStatusChipClasses = (status) => {
  switch (status) {
    case "On Time":
      return "bg-emerald-100 text-emerald-700";
    case "Late":
      return "bg-amber-100 text-amber-700";
    case "Planned Leave":
      return "bg-blue-100 text-blue-700";
    case "Unplanned Leave / Absent":
      return "bg-rose-100 text-rose-700";
    case "Sunday":
      return "bg-rose-50 text-rose-600";
    case "Company Holiday":
      return "bg-amber-50 text-amber-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
};

const getDisplayStatus = (status) => status === "Not Checked In" ? "" : status;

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
// AVATAR
// =========================================

const AVATAR_COLORS = [
  "bg-blue-100 text-blue-700",
  "bg-emerald-100 text-emerald-700",
  "bg-violet-100 text-violet-700",
  "bg-amber-100 text-amber-700",
  "bg-rose-100 text-rose-700",
  "bg-cyan-100 text-cyan-700",
  "bg-indigo-100 text-indigo-700",
  "bg-teal-100 text-teal-700",
];

const getInitials = (name) => {
  if (!name) return "";
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const getAvatarColor = (name) => {
  const text = String(name || "");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 1000;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

const Avatar = ({ name, size = "md" }) => {
  const initials = getInitials(name);
  const sizeClasses = size === "sm" ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm";

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${sizeClasses} ${getAvatarColor(name)}`}
    >
      {initials || <UserRound size={16} />}
    </div>
  );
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

const EditTimeButton = ({ onClick, label }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className="ml-2 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
  >
    <Pencil size={13} />
  </button>
);

// =========================================
// ATTENDANCE EDIT MODAL
// =========================================

const AttendanceEditModal = ({ editData, onClose, onSave, saving }) => {
  const [checkInTime, setCheckInTime] = useState(
    getTimeInputValue(editData?.attendance?.checkIn)
  );
  const [checkOutTime, setCheckOutTime] = useState(
    getTimeInputValue(editData?.attendance?.checkOut)
  );

  if (!editData) return null;

  const handleSubmit = (event) => {
    event.preventDefault();

    if (!checkInTime && !checkOutTime) {
      toast.error("Please provide at least one attendance time.");
      return;
    }

    onSave({
      employeeId: editData.employee?._id,
      date: editData.date,
      checkInTime,
      checkOutTime,
    });
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-bold text-slate-800">Edit Attendance</h3>
            <p className="mt-1 text-xs text-slate-500">
              Add or update employee attendance time.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="font-semibold text-slate-800">
              {getEmployeeName(editData.employee)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Employee ID: {getEmployeeId(editData.employee)}
            </p>
            <p className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <CalendarDays size={15} />
              {formatDate(editData.date)}
            </p>
          </div>

          <div>
            <label
              htmlFor="edit-check-in"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Check In Time
            </label>
            <div className="relative">
              <LogIn
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-600"
              />
              <input
                id="edit-check-in"
                type="time"
                value={checkInTime}
                onChange={(event) => setCheckInTime(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-check-out"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Check Out Time
            </label>
            <div className="relative">
              <LogOut
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-600"
              />
              <input
                id="edit-check-out"
                type="time"
                value={checkOutTime}
                onChange={(event) => setCheckOutTime(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Leave an existing time unchanged if you do not want to modify it. At
            least one time is required.
          </p>

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================
// HR: ALL EMPLOYEES ATTENDANCE PAGE
// =========================================

const HRAllEmployeesAttendance = () => {
  const today = getTodayDate();
  const currentMonth = getCurrentMonth();

  // VIEW STATES
  const [isCompanyWide, setIsCompanyWide] = useState(null);
  const [attendanceView, setAttendanceView] = useState("single");
  
  const [selectedDate, setSelectedDate] = useState(today);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [approvedLeaveRequests, setApprovedLeaveRequests] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(
    String(currentMonth.month).padStart(2, "0")
  );
  const [selectedYear, setSelectedYear] = useState(String(currentMonth.year));

  // People filter: empty array = everyone
  const [selectedPeopleIds, setSelectedPeopleIds] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");

  // DATA
  const [companyAttendance, setCompanyAttendance] = useState([]);
  const [companyAttendanceGroups, setCompanyAttendanceGroups] = useState([]);
  const [summary, setSummary] = useState({
    totalEmployees: 0,
    checkedIn: 0,
    checkedOut: 0,
    notCheckedIn: 0,
  });

  // Key: employeeMongoId_YYYY-MM-DD, Value: "Full Day" / "Half Day"
  const [approvedLeaveDates, setApprovedLeaveDates] = useState({});
  const [companyHolidayDates, setCompanyHolidayDates] = useState([]);

  // LOADING
  const [loading, setLoading] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editData, setEditData] = useState(null);

  // =========================================
  // PEOPLE OPTIONS (for the multi-select)
  // =========================================

  const peopleOptions = useMemo(() => {
    const employees =
      attendanceView === "single"
        ? companyAttendance.map((record) => record.employee)
        : companyAttendanceGroups.map((item) => item.employee);

    const seen = new Map();

    employees.forEach((employee) => {
      const id = getEmployeeMongoId(employee);
      if (!id || seen.has(id)) return;

      seen.set(id, {
        id,
        name: employee?.name || "Unknown employee",
        empId: employee?.empId || "",
      });
    });

    return [...seen.values()];
  }, [attendanceView, companyAttendance, companyAttendanceGroups]);

  const isEmployeeSelected = useCallback(
    (employee) =>
      selectedPeopleIds.length === 0 ||
      selectedPeopleIds.includes(getEmployeeMongoId(employee)),
    [selectedPeopleIds]
  );

  // =========================================
  // STATUS HELPERS
  // =========================================

  const getApprovedLeaveType = useCallback(
    (employee, dateKey) => {
      const employeeId = employee?._id || employee?.employeeId?._id;
      if (!employeeId || !dateKey) return null;
      return approvedLeaveDates[`${employeeId}_${dateKey}`] || null;
    },
    [approvedLeaveDates]
  );

const getEmployeeDayStatus = useCallback(
  (employee, attendance, dateKey) => {
    if (!attendance?.checkIn) {
      if (isSunday(dateKey)) return "Sunday";
      if (companyHolidayDates.includes(dateKey)) return "Company Holiday";
      if (getApprovedLeaveType(employee, dateKey)) return "Planned Leave";
      if (dateKey < today) return "Unplanned Leave / Absent";

      if (
        dateKey === today &&
        getNowMinutes() > ABSENT_CUTOFF_MINUTES
      ) {
        return "Unplanned Leave / Absent";
      }

      return "Not Checked In";
    }

    const minutes = getCheckInMinutes(attendance.checkIn);
    if (minutes === null) return "Not Checked In";

    return minutes <= ON_TIME_LIMIT_MINUTES ? "On Time" : "Late";
  },
  [companyHolidayDates, getApprovedLeaveType, today]
);

  // =========================================
  // LOAD APPROVED LEAVES (HR)
  // =========================================

const loadApprovedLeaves = useCallback(async () => {
  try {
    const response = await api.get("/leaves/all-employee-leaves");

const requests = response.data?.requests || [];
    setApprovedLeaveRequests(requests);

    const leaveMap = {};

    requests.forEach((request) => {
      if (request?.status !== "Approved") return;

      const employeeId = getEmployeeMongoId(request.employeeId);
      if (!employeeId || !Array.isArray(request.leaveDates)) return;

      request.leaveDates.forEach((day) => {
        const dateKey = getAttendanceDateKey(day.date);
        if (!dateKey) return;

        leaveMap[`${employeeId}_${dateKey}`] = day.dayType || "Full Day";
      });
    });

    setApprovedLeaveDates(leaveMap);
  } catch (error) {
    setApprovedLeaveRequests([]);
    setApprovedLeaveDates({});

    toast.error(
      error.response?.data?.message ||
        "Failed to load approved employee leaves."
    );
  }
}, []);

  // =========================================
  // LOAD COMPANY ATTENDANCE
  // =========================================

  const loadAttendanceData = useCallback(async () => {
    if (attendanceView === "range" && startDate > endDate) {
      throw new Error("Start date cannot be after end date.");
    }

    if (
      attendanceView === "monthly" &&
      (!selectedYear ||
        !Number.isInteger(Number(selectedYear)) ||
        Number(selectedYear) < 1000 ||
        Number(selectedYear) > currentMonth.year ||
        !selectedMonth ||
        Number(selectedMonth) < 1 ||
        Number(selectedMonth) > 12)
    ) {
      throw new Error("Please select a valid month and year.");
    }

    let response;

    if (attendanceView === "single") {
      response = await api.get("/attendance/company", {
        params: { date: selectedDate },
      });
    } else if (attendanceView === "range") {
      response = await api.get("/attendance/date-range", {
        params: { startDate, endDate },
      });
    } else {
      response = await api.get("/attendance/monthly", {
        params: { month: Number(selectedMonth), year: Number(selectedYear) },
      });
    }

    if (typeof response.data?.isCompanyWide !== "boolean") {
      throw new Error(
        "Attendance access information is missing. Please add isCompanyWide to the attendance controller responses."
      );
    }

    const companyWide = response.data.isCompanyWide;
    setIsCompanyWide(companyWide);

    // Not an HR / company-wide viewer: nothing more to load here
    if (!companyWide) return false;

    const records = response.data?.records || [];

    setCompanyAttendanceGroups(attendanceView === "single" ? [] : records);

    const normalizedRecords =
      attendanceView === "single"
        ? records
        : records.flatMap((item) => {
            const attendanceRecords = item.attendance || [];

            if (attendanceRecords.length === 0) {
              return [
                {
                  employee: item.employee,
                  attendanceDate: null,
                  checkIn: null,
                  checkOut: null,
                  attendance: null,
                },
              ];
            }

            return attendanceRecords.map((attendance) => ({
              ...attendance,
              employee: item.employee,
              attendanceDate: attendance.attendanceDate,
              attendance,
            }));
          });

    setCompanyAttendance(normalizedRecords);

    // DATE KEYS
    let dateKeys = [];

    if (attendanceView === "single") {
      dateKeys = [selectedDate];
    } else if (attendanceView === "range") {
      dateKeys = getDateKeysBetween(startDate, endDate);
    } else {
      dateKeys = getMonthDateKeys(selectedMonth, selectedYear).filter(
        (dateKey) => dateKey <= getTodayDate()
      );
    }

    // HOLIDAYS
    const years = [...new Set(dateKeys.map((dateKey) => dateKey.slice(0, 4)))];

    const holidayResponses = await Promise.all(
      years.map((year) =>
        api.get("/holidays/employee", { params: { year: Number(year) } })
      )
    );

    const holidayDates = new Set(
      holidayResponses.flatMap((holidayResponse) =>
        (holidayResponse.data?.holidays || []).map((holiday) =>
          getAttendanceDateKey(holiday.date)
        )
      )
    );

    setCompanyHolidayDates([...holidayDates]);

    // WORKING DAYS (exclude Sunday + holidays)
    const eligibleDateKeys = dateKeys.filter(
      (dateKey) => !isSunday(dateKey) && !holidayDates.has(dateKey)
    );
    const eligibleDateSet = new Set(eligibleDateKeys);

    // SUMMARY
    const totalEmployees = response.data?.totalEmployees ?? records.length;

    const getRecordDate = (item) =>
      attendanceView === "single"
        ? selectedDate
        : getAttendanceDateKey(item.attendanceDate);

    const checkedInCount = normalizedRecords.filter(
      (item) => eligibleDateSet.has(getRecordDate(item)) && Boolean(item.checkIn)
    ).length;

    const checkedOutCount = normalizedRecords.filter(
      (item) => eligibleDateSet.has(getRecordDate(item)) && Boolean(item.checkOut)
    ).length;

    setSummary({
      totalEmployees,
      checkedIn: checkedInCount,
      checkedOut: checkedOutCount,
      notCheckedIn: Math.max(
        0,
        totalEmployees * eligibleDateKeys.length - checkedInCount
      ),
    });

    return true;
  }, [
    attendanceView,
    selectedDate,
    startDate,
    endDate,
    selectedMonth,
    selectedYear,
    currentMonth.year,
  ]);

  const loadAttendance = useCallback(async () => {
    setLoading(true);

    try {
      const companyWide = await loadAttendanceData();

      if (companyWide) {
        await loadApprovedLeaves();

      } else {
        setApprovedLeaveRequests([]);
        setApprovedLeaveDates({});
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
  }, [loadAttendanceData, loadApprovedLeaves]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  // =========================================
  // EDIT ATTENDANCE
  // =========================================

  const openEditModal = (employee, date, attendance) => {
    setEditData({ employee, date, attendance: attendance || null });
  };

  const handleSaveAttendanceEdit = async (payload) => {
    if (!payload.employeeId || !payload.date) {
      toast.error("Employee and attendance date are required.");
      return;
    }

    const requestBody = { employeeId: payload.employeeId, date: payload.date };

    if (payload.checkInTime) requestBody.checkInTime = payload.checkInTime;
    if (payload.checkOutTime) requestBody.checkOutTime = payload.checkOutTime;

    if (!requestBody.checkInTime && !requestBody.checkOutTime) {
      toast.error("Please provide at least one attendance time.");
      return;
    }

    setSavingEdit(true);

    try {
      const response = await api.put(
        "/attendance/update-employee-time",
        requestBody
      );

      toast.success(
        response.data?.message || "Employee attendance updated successfully."
      );

      setEditData(null);
      await loadAttendance();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to update employee attendance."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  // =========================================
  // SINGLE DATE ROWS (people + status filter)
  // =========================================

  const singleRows = useMemo(() => {
    if (attendanceView !== "single") return [];

    return companyAttendance.map((record) => {
      const employee = record.employee;
      const attendance =
        record.attendance || (record.checkIn || record.checkOut ? record : null);

      return {
        employee,
        attendance,
        status: getEmployeeDayStatus(employee, attendance, selectedDate),
        duration: getDuration(attendance?.checkIn, attendance?.checkOut),
      };
    });
  }, [attendanceView, companyAttendance, selectedDate, getEmployeeDayStatus]);

  const filteredSingleRows = useMemo(() => {
    return singleRows.filter((row) => {
      if (!isEmployeeSelected(row.employee)) return false;

      return statusFilter === "all" || row.status === statusFilter;
    });
  }, [singleRows, isEmployeeSelected, statusFilter]);

  // =========================================
  // MATRIX DATES / MONTH GROUPS
  // =========================================

  const matrixDates = useMemo(() => {
    if (attendanceView === "range") return getDateKeysBetween(startDate, endDate);

    if (attendanceView === "monthly") {
      return getMonthDateKeys(selectedMonth, selectedYear).filter(
        (dateKey) => dateKey <= today
      );
    }

    return [];
  }, [attendanceView, startDate, endDate, selectedMonth, selectedYear, today]);

  const monthGroups = useMemo(() => {
    const groups = [];

    matrixDates.forEach((dateKey) => {
      const monthLabel = getMonthLabel(dateKey);
      const lastGroup = groups[groups.length - 1];

      if (lastGroup && lastGroup.label === monthLabel) {
        lastGroup.dates.push(dateKey);
      } else {
        groups.push({ label: monthLabel, dates: [dateKey] });
      }
    });

    return groups;
  }, [matrixDates]);

  // Employees for the matrix: people + status filter
  // (with a status selected, only employees having at least one matching day)
  const filteredMatrixEmployees = useMemo(() => {
    return companyAttendanceGroups.filter((item) => {
      if (!isEmployeeSelected(item.employee)) return false;

      if (statusFilter === "all") return true;

      const attendanceByDate = new Map(
        (item.attendance || []).map((attendance) => [
          getAttendanceDateKey(attendance.attendanceDate),
          attendance,
        ])
      );

      return matrixDates.some(
        (dateKey) =>
          getEmployeeDayStatus(
            item.employee,
            attendanceByDate.get(dateKey) || null,
            dateKey
          ) === statusFilter
      );
    });
  }, [
    companyAttendanceGroups,
    isEmployeeSelected,
    statusFilter,
    matrixDates,
    getEmployeeDayStatus,
  ]);

  // =========================================
  // FILTERED SUMMARY (PEOPLE + STATUS FILTER)
  // =========================================

  const displaySummary = useMemo(() => {
  const eligibleDates =
    attendanceView === "single"
      ? [selectedDate].filter(
          (dateKey) =>
            !isSunday(dateKey) &&
            !companyHolidayDates.includes(dateKey)
        )
      : matrixDates.filter(
          (dateKey) =>
            !isSunday(dateKey) &&
            !companyHolidayDates.includes(dateKey)
        );

  let totalEmployees = 0;
  let checkedIn = 0;
  let checkedOut = 0;
  let paidLeaves = 0;
  let unpaidLeaves = 0;

  const toLeaveNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  };

  const selectedEmployees = (
    attendanceView === "single"
      ? companyAttendance.map((record) => record.employee)
      : companyAttendanceGroups.map((item) => item.employee)
  ).filter((employee, index, employees) => {
    const employeeId = getEmployeeMongoId(employee);

    return (
      employeeId &&
      isEmployeeSelected(employee) &&
      employees.findIndex(
        (item) => getEmployeeMongoId(item) === employeeId
      ) === index
    );
  });

  totalEmployees =
  attendanceView === "single"
    ? filteredSingleRows.length
    : filteredMatrixEmployees.length;

  if (attendanceView === "single") {
    if (eligibleDates.length > 0) {
      checkedIn = filteredSingleRows.filter(
        (row) => Boolean(row.attendance?.checkIn)
      ).length;

      checkedOut = filteredSingleRows.filter(
        (row) => Boolean(row.attendance?.checkOut)
      ).length;
    }
  } else {
    filteredMatrixEmployees.forEach((item) => {
      const attendanceByDate = new Map(
        (item.attendance || []).map((attendance) => [
          getAttendanceDateKey(attendance.attendanceDate),
          attendance,
        ])
      );

      eligibleDates.forEach((dateKey) => {
        const attendance = attendanceByDate.get(dateKey);

        if (attendance?.checkIn) checkedIn += 1;
        if (attendance?.checkOut) checkedOut += 1;
      });
    });
  }

// Paid / Unpaid leave calculation
// Same date-wise allocation logic used in AllEmployeeLeaveReportsForHR.jsx.
// Allocate paid days first, then unpaid days, and count only dates in this view.
const selectedEmployeeIds = new Set(
  selectedEmployees.map((employee) => getEmployeeMongoId(employee))
);

const leaveDateWindow =
  attendanceView === "single"
    ? { from: selectedDate, to: selectedDate }
    : attendanceView === "range"
      ? { from: startDate, to: endDate }
      : {
          from: matrixDates[0] || "",
          to: matrixDates[matrixDates.length - 1] || "",
        };

approvedLeaveRequests.forEach((leave) => {
  if (leave?.status !== "Approved") return;

  const employeeId = getEmployeeMongoId(leave.employeeId);
  if (!employeeId || !selectedEmployeeIds.has(employeeId)) return;

  let paidLeft = toLeaveNumber(leave.leaveDays);
  let unpaidLeft = toLeaveNumber(leave.unpaidDays);

  // Fallback matches the leave report when both split values are absent/zero.
  if (!paidLeft && !unpaidLeft) {
    if (leave.leaveType === "Unpaid Leave" || leave.isUnpaidLeave === true) {
      unpaidLeft = toLeaveNumber(leave.totalDays);
    } else {
      paidLeft = toLeaveNumber(leave.totalDays);
    }
  }

  const leaveDates = Array.isArray(leave.leaveDates)
    ? [...leave.leaveDates].sort(
        (a, b) => new Date(a.date) - new Date(b.date)
      )
    : [];

  const dateEntries = leaveDates.length
    ? leaveDates.map((day) => ({
        key: getAttendanceDateKey(day.date),
        days: String(day.dayType || "Full Day")
          .toLowerCase()
          .includes("half")
          ? 0.5
          : 1,
      }))
    : [{ key: "", days: toLeaveNumber(leave.totalDays) }];

  dateEntries.forEach(({ key, days }) => {
    const paid = Math.min(days, paidLeft);
    const unpaid = Math.min(days - paid, unpaidLeft);

    // Consume allocation in chronological order even when a date is outside
    // the selected window, exactly like the leave report's getUsage().
    paidLeft -= paid;
    unpaidLeft -= unpaid;

    const inPeriod =
      key &&
      leaveDateWindow.from &&
      leaveDateWindow.to &&
      key >= leaveDateWindow.from &&
      key <= leaveDateWindow.to;

    if (!inPeriod) return;

    paidLeaves += paid;
    unpaidLeaves += unpaid;
  });
});

  // Not Checked In calculation
  let notCheckedIn = 0;

  if (attendanceView === "single") {
    notCheckedIn = filteredSingleRows.filter(
      (row) =>
        !row.attendance?.checkIn &&
        getApprovedLeaveType(row.employee, selectedDate) !== "Full Day" &&
        eligibleDates.length > 0
    ).length;
  } else {
    notCheckedIn = filteredMatrixEmployees.reduce((count, item) => {
      const attendanceByDate = new Map(
        (item.attendance || []).map((attendance) => [
          getAttendanceDateKey(attendance.attendanceDate),
          attendance,
        ])
      );

      return (
        count +
        eligibleDates.filter((dateKey) => {
          const attendance = attendanceByDate.get(dateKey);
          const leaveType = getApprovedLeaveType(item.employee, dateKey);

          return !attendance?.checkIn && leaveType !== "Full Day";
        }).length
      );
    }, 0);
  }

  return {
    totalEmployees,
    eligibleDays: eligibleDates.length,
    checkedIn,
    checkedOut,
    notCheckedIn,
    paidLeaves,
    unpaidLeaves,
  };
}, [
  attendanceView,
  selectedDate,
  matrixDates,
  companyHolidayDates,
  filteredSingleRows,
  filteredMatrixEmployees,
  companyAttendance,
  companyAttendanceGroups,
  selectedPeopleIds,
  approvedLeaveRequests,
  getApprovedLeaveType,
  isEmployeeSelected,
]);

  // =========================================
  // DATE CELL HELPERS
  // =========================================

  const isCompanyHoliday = (dateKey) => companyHolidayDates.includes(dateKey);

  const getMatrixDateClasses = (dateKey) => {
    if (isSunday(dateKey)) return "bg-rose-100 text-rose-700 border-rose-200";
    if (isCompanyHoliday(dateKey)) {
      return "bg-amber-100 text-amber-800 border-amber-200";
    }
    return "bg-slate-50 text-slate-600 border-slate-200";
  };

  const getMatrixCellClasses = (employee, dateKey) => {
    if (isSunday(dateKey)) return "bg-rose-50 text-rose-700";
    if (isCompanyHoliday(dateKey)) return "bg-amber-50 text-amber-800";
    if (getApprovedLeaveType(employee, dateKey)) {
      return "bg-emerald-100 text-emerald-800";
    }
    return "bg-white";
  };

  // =========================================
  // EXPORT EXCEL (DATE RANGE + MONTHLY)
  // =========================================

  const handleExportAttendance = () => {
    if (!["range", "monthly"].includes(attendanceView)) {
      toast.info("Excel export is available for Date Range and Monthly views.");
      return;
    }

    if (
      attendanceView === "range" &&
      (!startDate || !endDate || startDate > endDate)
    ) {
      toast.error("Please select a valid date range.");
      return;
    }

    if (
      attendanceView === "monthly" &&
      (!selectedMonth ||
        !selectedYear ||
        Number(selectedYear) < 1000 ||
        Number(selectedYear) > currentMonth.year)
    ) {
      toast.error("Please select a valid month and year.");
      return;
    }

    const exportDates =
      attendanceView === "range"
        ? getDateKeysBetween(startDate, endDate)
        : getMonthDateKeys(selectedMonth, selectedYear);

    if (exportDates.length === 0) {
      toast.error("No dates available to export.");
      return;
    }

    if (!companyAttendanceGroups.length) {
      toast.error("No attendance data available to export.");
      return;
    }

    const headerDateCells = exportDates
      .map((dateKey) => {
        let background = "#e2e8f0";
        let color = "#334155";
        let dayLabel = getWeekdayLabel(dateKey).toUpperCase();

        if (isSunday(dateKey)) {
          background = "#fecaca";
          color = "#991b1b";
          dayLabel = "SUNDAY";
        } else if (isCompanyHoliday(dateKey)) {
          background = "#fde68a";
          color = "#92400e";
          dayLabel = "HOLIDAY";
        }

        return `
          <th style="background-color:${background};color:${color};border:1px solid #cbd5e1;padding:8px;min-width:115px;text-align:center;vertical-align:middle;">
            <strong>${escapeHTML(formatDate(dateKey))}</strong><br/>
            <span style="font-size:10px;">${escapeHTML(dayLabel)}</span>
          </th>
        `;
      })
      .join("");

    const employeeRows = filteredMatrixEmployees
      .map((item) => {
        const employee = item.employee;
        if (!employee) return "";

        const attendanceByDate = new Map(
          (item.attendance || []).map((attendance) => [
            getAttendanceDateKey(attendance.attendanceDate),
            attendance,
          ])
        );

        const dailyCells = exportDates
          .map((dateKey) => {
            const attendance = attendanceByDate.get(dateKey) || null;
            const leaveType = getApprovedLeaveType(employee, dateKey);

            let background = "#ffffff";
            let color = "#334155";
            let label = "";

            if (isSunday(dateKey)) {
              background = "#fee2e2";
              color = "#991b1b";
              label = "SUNDAY";
            } else if (isCompanyHoliday(dateKey)) {
              background = "#fef3c7";
              color = "#92400e";
              label = "COMPANY HOLIDAY";
            } else if (leaveType) {
              background = "#d1fae5";
              color = "#065f46";
              label = `APPROVED LEAVE${String(leaveType).toLowerCase().includes("half") ? " - HALF DAY" : ""}`;
            }

            const checkIn = attendance?.checkIn ? formatTime(attendance.checkIn) : "—";
            const checkOut = attendance?.checkOut ? formatTime(attendance.checkOut) : "—";

            // Future dates (monthly export) have no status
            const status =
              dateKey <= today
                ? getEmployeeDayStatus(employee, attendance, dateKey)
                : "";

            return `
              <td style="background-color:${background};color:${color};border:1px solid #cbd5e1;padding:8px;text-align:center;vertical-align:middle;min-width:115px;">
                ${label ? `<div style="font-weight:bold;font-size:10px;margin-bottom:5px;">${escapeHTML(label)}</div>` : ""}
                <div style="font-size:11px;"><strong>IN:</strong> ${escapeHTML(checkIn)}</div>
                <div style="font-size:11px;margin-top:3px;"><strong>OUT:</strong> ${escapeHTML(checkOut)}</div>
                ${status ? `<div style="font-size:10px;margin-top:3px;"><strong>${escapeHTML(status)}</strong></div>` : ""}
              </td>
            `;
          })
          .join("");

        const department =
          employee?.departmentId?.departmentName ||
          employee?.department?.departmentName ||
          "—";

        return `
          <tr>
            <td style="border:1px solid #cbd5e1;padding:8px;font-weight:bold;min-width:160px;background-color:#ffffff;">${escapeHTML(getEmployeeName(employee))}</td>
            <td style="border:1px solid #cbd5e1;padding:8px;text-align:center;background-color:#ffffff;">${escapeHTML(getEmployeeId(employee))}</td>
            <td style="border:1px solid #cbd5e1;padding:8px;background-color:#ffffff;">${escapeHTML(department)}</td>
            ${dailyCells}
          </tr>
        `;
      })
      .filter(Boolean)
      .join("");

    if (!employeeRows) {
      toast.error("No employee records available to export.");
      return;
    }

    const reportTitle =
      attendanceView === "monthly"
        ? `Attendance Report - ${getMonthLabel(`${selectedYear}-${String(selectedMonth).padStart(2, "0")}-01`)}`
        : `Attendance Report - ${formatDate(startDate)} to ${formatDate(endDate)}`;

    const headStyle = "background-color:#dbeafe;border:1px solid #cbd5e1;padding:8px;";

    const html = `
      <html>
        <head>
          <meta charset="UTF-8" />
          <style>
            table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 11px; }
            th, td { mso-number-format: "\\@"; }
          </style>
        </head>
        <body>
          <table>
            <thead>
              <tr>
                <th colspan="${3 + exportDates.length}" style="background-color:#1e40af;color:#ffffff;font-size:16px;padding:12px;text-align:center;border:1px solid #1e40af;">
                  ${escapeHTML(reportTitle)}
                </th>
              </tr>
              <tr>
                <th style="${headStyle}">Employee Name</th>
                <th style="${headStyle}">Employee ID</th>
                <th style="${headStyle}">Department</th>
                ${headerDateCells}
              </tr>
            </thead>
            <tbody>${employeeRows}</tbody>
          </table>

          <br/>

          <table>
            <tr>
              <td style="background-color:#fee2e2;border:1px solid #cbd5e1;padding:7px;">Sunday</td>
              <td style="background-color:#fef3c7;border:1px solid #cbd5e1;padding:7px;">Company Holiday</td>
              <td style="background-color:#d1fae5;border:1px solid #cbd5e1;padding:7px;">Approved Leave</td>
              <td style="background-color:#ffffff;border:1px solid #cbd5e1;padding:7px;">Working Day</td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const filename =
      attendanceView === "monthly"
        ? `Attendance_${selectedYear}_${String(selectedMonth).padStart(2, "0")}.xls`
        : `Attendance_${startDate}_to_${endDate}.xls`;

    try {
      downloadExcelFile(html, filename);
      toast.success("Attendance Excel file downloaded successfully.");
    } catch (error) {
      toast.error("Unable to export attendance.");
    }
  };

  // =========================================
  // UI
  // =========================================

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  const cellClass = "border-b border-slate-100 bg-white px-5 py-3.5 group-hover:bg-blue-50";

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* PAGE HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
            <Building2 size={24} />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-800">
              All Employees Attendance
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage and monitor company employee attendance.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadAttendance}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* ACCESS CHECK LOADING */}
      {isCompanyWide === null && loading && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
          <LoaderCircle size={18} className="animate-spin" />
          Checking attendance access...
        </div>
      )}

      {/* NO ACCESS */}
      {isCompanyWide === false && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-10 text-center">
          <AlertCircle size={32} className="mx-auto text-slate-300" />
          <p className="mt-3 font-medium text-slate-700">Access denied</p>
          <p className="mt-1 text-sm text-slate-500">
            Only HR can view all employees' attendance.
          </p>
        </div>
      )}

      {isCompanyWide === true && (
        <section className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="space-y-5 border-b border-slate-200 p-5">
              {/* TABS */}
              <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-100 p-1 sm:grid-cols-3">
                {[
                  { value: "single", label: "Single Date" },
                  { value: "range", label: "Date Range" },
                  { value: "monthly", label: "Monthly" },
                ].map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setAttendanceView(tab.value)}
                    className={`rounded-lg px-3 py-3 text-sm font-semibold transition ${
                      attendanceView === tab.value
                        ? "bg-white text-blue-700 shadow-sm"
                        : "text-slate-600 hover:bg-white/70"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* SINGLE DATE */}
              {attendanceView === "single" && (
                <div className="max-w-xs">
                  <label
                    htmlFor="hr-attendance-date"
                    className="mb-1.5 block text-xs font-semibold text-slate-600"
                  >
                    Select Date
                  </label>
                  <input
                    id="hr-attendance-date"
                    type="date"
                    value={selectedDate}
                    max={today}
                    onChange={(event) => setSelectedDate(event.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              {/* DATE RANGE */}
              {attendanceView === "range" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="hr-attendance-start-date"
                      className="mb-1.5 block text-xs font-semibold text-slate-600"
                    >
                      Start Date
                    </label>
                    <input
                      id="hr-attendance-start-date"
                      type="date"
                      value={startDate}
                      max={today}
                      onChange={(event) => setStartDate(event.target.value)}
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="hr-attendance-end-date"
                      className="mb-1.5 block text-xs font-semibold text-slate-600"
                    >
                      End Date
                    </label>
                    <input
                      id="hr-attendance-end-date"
                      type="date"
                      value={endDate}
                      min={startDate}
                      max={today}
                      onChange={(event) => setEndDate(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {/* MONTHLY */}
              {attendanceView === "monthly" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="hr-attendance-month"
                      className="mb-1.5 block text-xs font-semibold text-slate-600"
                    >
                      Select Month
                    </label>
                    <select
                      id="hr-attendance-month"
                      value={selectedMonth}
                      onChange={(event) => setSelectedMonth(event.target.value)}
                      className={inputClass}
                    >
                      {[
                        "January",
                        "February",
                        "March",
                        "April",
                        "May",
                        "June",
                        "July",
                        "August",
                        "September",
                        "October",
                        "November",
                        "December",
                      ].map((month, index) => (
                        <option
                          key={month}
                          value={String(index + 1).padStart(2, "0")}
                        >
                          {month}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="hr-attendance-year"
                      className="mb-1.5 block text-xs font-semibold text-slate-600"
                    >
                      Select Year
                    </label>
                    <input
                      id="hr-attendance-year"
                      type="number"
                      min="1000"
                      max={currentMonth.year}
                      value={selectedYear}
                      onChange={(event) => setSelectedYear(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {/* PEOPLE + STATUS FILTER */}
              <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[1fr_260px]">
                <PeopleMultiSelect
                  inputId="hr-attendance-people"
                  people={peopleOptions}
                  selectedIds={selectedPeopleIds}
                  onChange={setSelectedPeopleIds}
                />

                <div>
                  <label
                    htmlFor="hr-attendance-status"
                    className="mb-1.5 block text-xs font-semibold text-slate-600"
                  >
                    Status
                  </label>
                  <div className="relative">
                    <Filter
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <select
                      id="hr-attendance-status"
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      <option value="all">All Status</option>
                      {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* EXPORT */}
              {(attendanceView === "range" || attendanceView === "monthly") && (
                <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-500">
                    Export attendance with Sunday, holiday and approved leave
                    colors.
                  </p>

                  <button
                    type="button"
                    onClick={handleExportAttendance}
                    disabled={loading || companyAttendanceGroups.length === 0}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download size={17} />
                    Export Excel
                  </button>
                </div>
              )}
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
            <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 xl:grid-cols-7">
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="rounded-lg bg-white p-2.5 text-slate-600 shadow-sm">
                  <Users size={18} />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Total Employees
                  </p>
                  <p className="mt-0.5 text-2xl font-bold text-slate-800">
                    {displaySummary.totalEmployees}
                  </p>
                </div>
              </div>

              {/* ELIGIBLE DAYS */}
<div className="flex items-center gap-3 rounded-xl border border-cyan-100 bg-cyan-50 p-4">
  <div className="rounded-lg bg-white p-2.5 text-cyan-600 shadow-sm">
    <CalendarDays size={18} />
  </div>
  <div>
    <p className="text-xs font-medium text-cyan-700">Eligible Days</p>
    <p className="mt-0.5 text-2xl font-bold text-cyan-700">
      {displaySummary.eligibleDays}
    </p>
  </div>
</div>

              <div className="flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4">
                <div className="rounded-lg bg-white p-2.5 text-blue-600 shadow-sm">
                  <LogIn size={18} />
                </div>
                <div>
                  <p className="text-xs font-medium text-blue-700">Checked In</p>
                  <p className="mt-0.5 text-2xl font-bold text-blue-700">
                    {displaySummary.checkedIn}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                <div className="rounded-lg bg-white p-2.5 text-emerald-600 shadow-sm">
                  <CheckCircle2 size={18} />
                </div>
                <div>
                  <p className="text-xs font-medium text-emerald-700">
                    Checked Out
                  </p>
                  <p className="mt-0.5 text-2xl font-bold text-emerald-700">
                    {displaySummary.checkedOut}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-amber-100 bg-amber-50 p-4">
                <div className="rounded-lg bg-white p-2.5 text-amber-600 shadow-sm">
                  <AlertCircle size={18} />
                </div>
                <div>
                  <p className="text-xs font-medium text-amber-700">
                    Not Checked In
                  </p>
                  <p className="mt-0.5 text-2xl font-bold text-amber-700">
                    {displaySummary.notCheckedIn}
                  </p>
                </div>
              </div>
                          {/* PAID LEAVES */}
<div className="flex items-center gap-3 rounded-xl border border-violet-100 bg-violet-50 p-4">
  <div className="rounded-lg bg-white p-2.5 text-violet-600 shadow-sm">
    <CalendarCheck size={18} />
  </div>

  <div>
    <p className="text-xs font-medium text-violet-700">
      Paid Leaves
    </p>
    <p className="mt-0.5 text-2xl font-bold text-violet-700">
      {displaySummary.paidLeaves}
    </p>
  </div>
</div>

{/* UNPAID LEAVES */}
<div className="flex items-center gap-3 rounded-xl border border-rose-100 bg-rose-50 p-4">
  <div className="rounded-lg bg-white p-2.5 text-rose-600 shadow-sm">
    <CalendarX size={18} />
  </div>

  <div>
    <p className="text-xs font-medium text-rose-700">
      Unpaid Leaves
    </p>
    <p className="mt-0.5 text-2xl font-bold text-rose-700">
      {displaySummary.unpaidLeaves}
    </p>
  </div>
</div>
            </div>

            {/* TABLE / MATRIX */}
            <div className="px-5 pb-5">
              {loading ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 p-10 text-sm text-slate-500">
                  <LoaderCircle size={18} className="animate-spin" />
                  Loading attendance...
                </div>
              ) : attendanceView === "single" ? (
                filteredSingleRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-10 text-center">
                    <Users size={32} className="mx-auto text-slate-300" />
                    <p className="mt-3 font-medium text-slate-700">
                      {selectedPeopleIds.length > 0 || statusFilter !== "all"
                        ? "No matching employees found"
                        : "No attendance records found"}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      No attendance information is available for this selection.
                    </p>
                  </div>
                ) : (
                  <DualScrollTable maxHeight="68vh">
                    <table className="w-full min-w-[1150px] border-separate border-spacing-0 text-left text-sm">
                      <thead>
                        <tr>
                          {[
                            "Employee",
                            "Employee ID",
                            "Attendance Date",
                            "Department",
                            "Check In",
                            "Check Out",
                            "Duration",
                            "Status",
                          ].map((heading, index) => (
                            <th
                              key={heading}
                              className={`sticky top-0 border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-xs font-semibold tracking-wide text-slate-500 ${
                                index === 0 ? "left-0 z-30" : "z-20"
                              }`}
                            >
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {filteredSingleRows.map((row, index) => {
                          const { employee, attendance, status, duration } = row;

                          return (
                            <tr
                              key={`${employee?._id || index}-${index}`}
                              className="group"
                            >
                              <td className="sticky left-0 z-10 border-b border-slate-100 bg-white px-5 py-3.5 group-hover:bg-blue-50">
                                <div className="flex items-center gap-3">
                                  <Avatar name={employee?.name} />
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-slate-800">
                                      {getEmployeeName(employee)}
                                    </p>
                                    {employee?.email && (
                                      <p className="truncate text-xs text-slate-500">
                                        {employee.email}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td className={cellClass}>
                                <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-600">
                                  {getEmployeeId(employee)}
                                </span>
                              </td>

                              <td className={`${cellClass} text-slate-600`}>
                                <span className="inline-flex items-center gap-2">
                                  <CalendarDays size={14} className="text-slate-400" />
                                  {formatDate(selectedDate)}
                                </span>
                              </td>

                              <td className={cellClass}>
                                {employee?.departmentId?.departmentName ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700 ring-1 ring-inset ring-violet-100">
                                    <Building2 size={12} />
                                    {employee.departmentId.departmentName}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>

                              <td className={cellClass}>
                                <div className="flex items-center justify-center gap-1">
                                  <TimePill value={attendance?.checkIn} type="in" />
                                  {/* <EditTimeButton
                                    label="Edit Check In Time"
                                    onClick={() =>
                                      openEditModal(employee, selectedDate, attendance)
                                    }
                                  /> */}
                                </div>
                              </td>

                              <td className={cellClass}>
                                <div className="flex items-center justify-center gap-1">
                                  <TimePill value={attendance?.checkOut} type="out" />
                                  {/* <EditTimeButton
                                    label="Edit Check Out Time"
                                    onClick={() =>
                                      openEditModal(employee, selectedDate, attendance)
                                    }
                                  /> */}
                                </div>
                              </td>

                              <td className={cellClass}>
                                {duration === "—" ? (
                                  <span className="text-slate-300">—</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
                                    <Clock size={12} />
                                    {duration}
                                  </span>
                                )}
                              </td>

<td className={cellClass}>
  {getDisplayStatus(status) && (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold ${getStatusChipClasses(status)}`}
    >
      {getDisplayStatus(status)}
    </span>
  )}
</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </DualScrollTable>
                )
              ) : filteredMatrixEmployees.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-10 text-center">
                  <Users size={32} className="mx-auto text-slate-300" />
                  <p className="mt-3 font-medium text-slate-700">
                    {selectedPeopleIds.length > 0 || statusFilter !== "all"
                      ? "No matching employees found"
                      : "No employees found"}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    No employee attendance information is available.
                  </p>
                </div>
              ) : (
                <DualScrollTable maxHeight="72vh">
                  <table className="border-separate border-spacing-0 text-center text-xs">
                    <thead>
                      <tr>
                        <th
                          rowSpan={2}
                          className="sticky left-0 top-0 z-40 min-w-[220px] border-b border-r border-slate-200 bg-slate-100 px-4 py-3 text-left text-sm font-bold text-slate-700"
                        >
                          Employee
                        </th>

                        {monthGroups.map((group) => (
                          <th
                            key={group.label}
                            colSpan={group.dates.length}
                            style={{ height: 44 }}
                            className="sticky top-0 z-20 border-b border-r border-blue-100 bg-blue-50 px-3 text-left text-sm font-bold text-blue-800"
                          >
                            <span className="sticky left-[236px]">{group.label}</span>
                          </th>
                        ))}
                      </tr>

                      <tr>
                        {matrixDates.map((dateKey) => (
                          <th
                            key={dateKey}
                            style={{ top: 44 }}
                            className={`sticky z-20 min-w-[108px] border-b border-r px-2 py-2 font-semibold ${getMatrixDateClasses(dateKey)}`}
                          >
                            <div className="flex flex-col items-center gap-1">
                              <span
                                className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${
                                  dateKey === today ? "bg-blue-600 text-white" : ""
                                }`}
                              >
                                {getDayNumber(dateKey)}
                              </span>

                              <span className="text-[11px] font-medium opacity-80">
                                {getWeekdayLabel(dateKey)}
                              </span>

                              {isSunday(dateKey) && (
                                <span className="text-[9px] font-bold">SUNDAY</span>
                              )}

                              {!isSunday(dateKey) && isCompanyHoliday(dateKey) && (
                                <span className="text-[9px] font-bold">HOLIDAY</span>
                              )}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {filteredMatrixEmployees.map((item, index) => {
                        const employee = item.employee;

                        const attendanceByDate = new Map(
                          (item.attendance || []).map((attendance) => [
                            getAttendanceDateKey(attendance.attendanceDate),
                            attendance,
                          ])
                        );

                        return (
                          <tr key={employee?._id || index} className="group">
                            <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-4 py-3 text-left group-hover:bg-blue-50">
                              <div className="flex min-w-[190px] items-center gap-3">
                                <Avatar name={employee?.name} size="sm" />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-800">
                                    {getEmployeeName(employee)}
                                  </p>
                                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                    {getEmployeeId(employee)}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {matrixDates.map((dateKey) => {
                              const attendance = attendanceByDate.get(dateKey) || null;
                              const leaveType = getApprovedLeaveType(employee, dateKey);
                              const status = getEmployeeDayStatus(
                                employee,
                                attendance,
                                dateKey
                              );

                              // With a status selected, dim non-matching days
                              const dimmed =
                                statusFilter !== "all" && status !== statusFilter;

                              return (
                                <td
                                  key={dateKey}
                                  className={`min-w-[108px] border-b border-r border-slate-100 px-2 py-2.5 ${getMatrixCellClasses(employee, dateKey)}`}
                                >
                                  <div
                                    className={`mx-auto w-[104px] space-y-1 rounded-lg border px-1.5 py-2 shadow-sm transition-opacity ${
                                      dimmed ? "opacity-30" : ""
                                    } ${
                                      leaveType &&
                                      !isSunday(dateKey) &&
                                      !isCompanyHoliday(dateKey)
                                        ? "border-emerald-300 bg-emerald-100"
                                        : isSunday(dateKey)
                                          ? "border-rose-200 bg-rose-50"
                                          : isCompanyHoliday(dateKey)
                                            ? "border-amber-200 bg-amber-50"
                                            : "border-slate-200 bg-white"
                                    }`}
                                  >
                                    <div className="flex items-center justify-center gap-0.5">
                                      <span className="text-blue-700">
                                        <LogIn size={11} />
                                      </span>
                                      <span className="font-semibold tabular-nums text-blue-700">
                                        {formatTime(attendance?.checkIn)}
                                      </span>
                                      <button
                                        type="button"
                                        title="Edit Check In"
                                        onClick={() =>
                                          openEditModal(employee, dateKey, attendance)
                                        }
                                        className="ml-0.5 rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-700"
                                      >
                                        <Pencil size={11} />
                                      </button>
                                    </div>

                                    <div className="flex items-center justify-center gap-0.5">
                                      <span className="text-emerald-700">
                                        <LogOut size={11} />
                                      </span>
                                      <span
                                        className={`font-semibold tabular-nums ${
                                          attendance?.checkOut
                                            ? "text-emerald-700"
                                            : "text-slate-400"
                                        }`}
                                      >
                                        {formatTime(attendance?.checkOut)}
                                      </span>
                                      <button
                                        type="button"
                                        title="Edit Check Out"
                                        onClick={() =>
                                          openEditModal(employee, dateKey, attendance)
                                        }
                                        className="ml-0.5 rounded p-1 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700"
                                      >
                                        <Pencil size={11} />
                                      </button>
                                    </div>
{getDisplayStatus(status) && (
  <div
    className={`mx-auto rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-tight ${getStatusChipClasses(status)}`}
  >
    {getDisplayStatus(status)}
  </div>
)}
                                    {leaveType &&
                                      !isSunday(dateKey) &&
                                      !isCompanyHoliday(dateKey) &&
                                      String(leaveType)
                                        .toLowerCase()
                                        .includes("half") && (
                                        <div className="text-[10px] font-bold text-emerald-800">
                                          Half Day Leave
                                        </div>
                                      )}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </DualScrollTable>
              )}
            </div>

            {/* FOOTER */}
            <div className="rounded-b-2xl border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500">
              Showing{" "}
              <span className="font-semibold text-slate-700">
                {attendanceView === "single"
                  ? filteredSingleRows.length
                  : filteredMatrixEmployees.length}
              </span>{" "}
              employees
              {attendanceView !== "single" && ` across ${matrixDates.length} days`}
              {statusFilter !== "all" && ` with status "${statusFilter}"`}
              {selectedPeopleIds.length > 0 &&
                ` (${selectedPeopleIds.length} selected)`}
              .
            </div>
          </div>

          {editData && (
            <AttendanceEditModal
              editData={editData}
              onClose={() => {
                if (!savingEdit) setEditData(null);
              }}
              onSave={handleSaveAttendanceEdit}
              saving={savingEdit}
            />
          )}
        </section>
      )}
    </div>
  );
};

export default HRAllEmployeesAttendance;