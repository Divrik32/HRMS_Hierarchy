import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Moon,
  Send,
  Sun,
  UserRound,
  Wallet,
  X,
  XCircle,
  RefreshCw,
} from "lucide-react";
import api from "../../api/axios";
import PeopleMultiSelect from "./PeopleMultiSelect"; // adjust path if you put it elsewhere

// Change this only if your Express router is mounted at a different path.
const LEAVE_API = "/leaves";

const FULL = "Full Day";
const HALF = "Half Day";

const SHORT_TYPE = {
  "Casual Leave": "Casual",
  "Sick Leave": "Sick",
  "Paid Leave": "Paid",
  "Comp-Off": "Comp-Off",
  "Unpaid Leave": "Unpaid",
};

const TYPE_KEY = {
  "Casual Leave": "casual",
  "Sick Leave": "sick",
  "Paid Leave": "paid",
  "Comp-Off": "compOff",
  "Unpaid Leave": "unpaid",
};

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const formatDays = (days) => {
  const value = Number(toNumber(days).toFixed(2));
  return Number.isInteger(value) ? value : value.toFixed(1);
};

const formatWith = (date, options, method = "toLocaleDateString") => {
  if (!date) return "N/A";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed[method]("en-IN", options);
};

const DATE_OPTIONS = { day: "2-digit", month: "short", year: "numeric" };

const formatDate = (date) => formatWith(date, DATE_OPTIONS);

const formatDateTime = (date) =>
  formatWith(
    date,
    { ...DATE_OPTIONS, hour: "2-digit", minute: "2-digit" },
    "toLocaleString"
  );

// Leave dates are stored at UTC midnight.
const formatLeaveDate = (date, withYear = true) =>
  formatWith(date, {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

const getTodayDate = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

// "YYYY-MM-DD" key (leave dates are stored at UTC midnight)
const getDateKey = (date) => {
  if (!date) return "";
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
};

const getMonthRange = (month, year) => {
  const m = Number(month);
  const y = Number(year);

  if (!Number.isInteger(m) || !Number.isInteger(y) || m < 1 || m > 12) {
    return null;
  }

  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");

  return {
    from: `${y}-${mm}-01`,
    to: `${y}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
};

const getEmployeeMongoId = (employee) => {
  if (!employee) return "";
  if (typeof employee === "string") return employee;
  return employee._id || employee.id || "";
};

const getLeaveDates = (leave) =>
  Array.isArray(leave?.leaveDates)
    ? [...leave.leaveDates].sort((a, b) => new Date(a.date) - new Date(b.date))
    : [];

const getStartDate = (leave) => getLeaveDates(leave)[0]?.date || null;

const getEndDate = (leave) => {
  const dates = getLeaveDates(leave);
  return dates.length ? dates[dates.length - 1].date : null;
};

const getLeaveBreakdown = (leave) => {
  const paidDays = toNumber(leave?.leaveDays);
  const unpaidDays = toNumber(leave?.unpaidDays);
  const items = [];

  if (paidDays > 0) {
    items.push({ leaveType: leave?.leaveType || "Paid Leave", days: paidDays });
  }

  if (unpaidDays > 0) {
    items.push({ leaveType: "Unpaid Leave", days: unpaidDays });
  }

  if (!items.length && toNumber(leave?.totalDays) > 0) {
    items.push({
      leaveType: leave?.leaveType || "Leave",
      days: toNumber(leave.totalDays),
    });
  }

  return items;
};

const getLeaveCategory = (leave) => {
  const paidDays = toNumber(leave?.leaveDays);
  const unpaidDays = toNumber(leave?.unpaidDays);

  if (paidDays > 0 && unpaidDays > 0) return "Mixed Leave";
  if (unpaidDays > 0) return "Unpaid Leave";
  if (leave?.leaveType === "Comp-Off") return "Comp-Off";

  return "Paid Leave";
};

const renderLeaveTitle = (leave) => {
  const paidDays = toNumber(leave?.leaveDays);
  const unpaidDays = toNumber(leave?.unpaidDays);

  if (paidDays > 0 && unpaidDays > 0) {
    return `${leave.leaveType || "Paid Leave"} + Unpaid`;
  }

  if (unpaidDays > 0) return "Unpaid Leave";

  return leave?.leaveType || "Leave Request";
};

const getListLabel = (leave) => {
  const paidDays = toNumber(leave?.leaveDays);
  const unpaidDays = toNumber(leave?.unpaidDays);
  const short = SHORT_TYPE[leave?.leaveType] || "Paid";

  if (paidDays > 0 && unpaidDays > 0) return `${short} + Unpaid leave`;
  if (unpaidDays > 0) return "Unpaid leave";

  return `${short} leave`;
};

const getRangeLabel = (leave) => {
  const start = formatLeaveDate(getStartDate(leave), false);
  const end = formatLeaveDate(getEndDate(leave), false);
  const days = toNumber(leave?.totalDays);
  const dayText = `${formatDays(days)} ${days === 1 ? "day" : "days"}`;

  if (start === "N/A") return dayText;

  return start === end
    ? `${start} (${dayText})`
    : `${start} to ${end} (${dayText})`;
};

/* =====================================================
   EMPLOYEE SUMMARY (TABLE + EXPORT)
===================================================== */

const HEADERS = [
  "Emp ID", "Employee Name", "Department",
  "Casual Used", "Casual Balance", "Sick Used", "Sick Balance",
  "Paid Used", "Paid Balance", "Compo-off Used", "Compo-off Balance",
  "Unpaid Used", "Applied Leaves", "Approved Leaves", "Rejected Leaves",
  "Total Leaves", "Leave Balance",
];

// Counts one employee's leave days inside the selected period.
// Mixed requests: paid days are used first, the rest are unpaid.
const getUsage = (leaves, view, dateWindow) => {
  const t = {
    casual: 0, sick: 0, paid: 0, compOff: 0, unpaid: 0,
    applied: 0, approved: 0, rejected: 0,
  };

  leaves.forEach((leave) => {
    const type = TYPE_KEY[leave.leaveType] || "paid";
    let paidLeft = toNumber(leave.leaveDays);
    let unpaidLeft = toNumber(leave.unpaidDays);

    if (!paidLeft && !unpaidLeft) {
      if (type === "unpaid") unpaidLeft = toNumber(leave.totalDays);
      else paidLeft = toNumber(leave.totalDays);
    }

    const dates = getLeaveDates(leave);
    const list = dates.length
      ? dates.map((d) => ({
          key: getDateKey(d.date),
          days: d.dayType === HALF ? 0.5 : 1,
        }))
      : [{ key: "", days: toNumber(leave.totalDays) }];

    list.forEach(({ key, days }) => {
      const paid = Math.min(days, paidLeft);
      const unpaid = Math.min(days - paid, unpaidLeft);
      paidLeft -= paid;
      unpaidLeft -= unpaid;

      const inPeriod =
        view === "all" ||
        (dateWindow && key >= dateWindow.from && key <= dateWindow.to);
      if (!inPeriod) return;

      t.applied += days;
      if (leave.status === "Rejected") t.rejected += days;

      if (leave.status === "Approved") {
        t.approved += days;
        t[type] += paid;
        t.unpaid += unpaid;
      }
    });
  });

  return t;
};

// CSV cell that Excel reads safely (no formulas from typed text)
const toCsvCell = (value) => {
  let text = String(value ?? "");
  if (typeof value === "string" && text.length > 1 && /^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
};

const EmployeeSummaryTable = ({ requests, view, dateWindow, peopleIds }) => {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);

  // Reload balances whenever requests reload (approve, reject, refresh)
  useEffect(() => {
    api
      .get(`${LEAVE_API}/all-employee-leave-balances`)
      .then((res) => setEmployees(res.data?.employees || []))
      .catch((error) =>
        toast.error(
          error.response?.data?.message || "Unable to load leave balances."
        )
      )
      .finally(() => setLoading(false));
  }, [requests]);

  const rows = employees
    .filter(
      ({ employee }) =>
        !peopleIds.length || peopleIds.includes(employee._id)
    )
    .map(({ employee, leaveBalance: b }) => {
      const t = getUsage(
        requests.filter(
          (r) => getEmployeeMongoId(r.employeeId) === employee._id
        ),
        view,
        dateWindow
      );
      const bal = (value) => (b ? toNumber(value) : "-");

      return {
        id: employee._id,
        cells: [
          employee.empId || "-",
          employee.name || "-",
          employee.departmentId?.departmentName || "-",
          t.casual, bal(b?.casualLeave),
          t.sick, bal(b?.sickLeave),
          t.paid, bal(b?.paidLeave),
          t.compOff, bal(b?.compOff),
          t.unpaid, t.applied, t.approved, t.rejected, t.approved,
          b
            ? toNumber(b.casualLeave) + toNumber(b.sickLeave) +
              toNumber(b.paidLeave) + toNumber(b.compOff)
            : "-",
        ],
      };
    });

  const period =
    view === "all"
      ? "All dates"
      : dateWindow
        ? `${dateWindow.from} to ${dateWindow.to}`
        : "No period selected";

  const exportExcel = () => {
    const csv = [HEADERS, ...rows.map((row) => row.cells)]
      .map((line) => line.map(toCsvCell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `Leave_Summary_${period.replace(/ /g, "_")}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Employee leave summary
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {period}. Balances are current.
          </p>
        </div>

        <button
          type="button"
          onClick={exportExcel}
          disabled={!rows.length}
          className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-800 disabled:opacity-50"
        >
          Export Excel
        </button>
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">
          Loading leave balances...
        </p>
      ) : !rows.length ? (
        <p className="py-8 text-center text-sm text-slate-500">
          No employees to show.
        </p>
      ) : (
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full border-collapse whitespace-nowrap text-sm">
            <thead>
              <tr>
                {HEADERS.map((header) => (
                  <th
                    key={header}
                    className="sticky top-0 border border-slate-200 bg-[#2d7a9c] px-3 py-2 text-center font-semibold text-white"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-sky-50">
                  {row.cells.map((value, index) => (
                    <td
                      key={HEADERS[index]}
                      className={`border border-slate-200 px-3 py-2 ${
                        index > 2 ? "text-right tabular-nums" : ""
                      }`}
                    >
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* =====================================================
   STATUS BADGE
===================================================== */

const STATUS_CONFIG = {
  Pending: {
    color: "bg-amber-50 text-amber-700 border-amber-200",
    icon: Clock,
  },
  Approved: {
    color: "bg-green-50 text-green-700 border-green-200",
    icon: CheckCircle2,
  },
  Rejected: {
    color: "bg-red-50 text-red-700 border-red-200",
    icon: XCircle,
  },
};

const LeaveStatusBadge = ({ status }) => {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.Pending;
  const StatusIcon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${config.color}`}
    >
      <StatusIcon size={14} />
      {status || "Pending"}
    </span>
  );
};

/* =====================================================
   LEAVE BREAKDOWN
===================================================== */

const LeaveTypeBreakdown = ({ leave }) => {
  const breakdown = getLeaveBreakdown(leave);

  if (!breakdown.length) {
    return (
      <p className="text-sm text-slate-500">
        No leave type breakdown available.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {breakdown.map((item, index) => (
        <div
          key={`${item.leaveType}-${index}`}
          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5"
        >
          <span className="text-sm font-medium text-slate-700">
            {item.leaveType}
          </span>
          <span
            className={`shrink-0 rounded-lg px-3 py-1 text-sm font-bold ${
              item.leaveType === "Unpaid Leave"
                ? "bg-amber-50 text-amber-700"
                : "bg-blue-50 text-blue-700"
            }`}
          >
            {formatDays(item.days)} {Number(item.days) === 1 ? "Day" : "Days"}
          </span>
        </div>
      ))}
    </div>
  );
};

const DailyLeaveBreakdown = ({ leave }) => {
  const dates = getLeaveDates(leave);

  if (!dates.length) {
    return (
      <p className="text-sm text-slate-500">
        Daily breakdown is not available for this request.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {dates.map((item, index) => {
        const isHalfDay = item.dayType === HALF;

        return (
          <div
            key={`${item.date}-${index}`}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5"
          >
            <div className="flex items-center gap-2">
              {isHalfDay ? (
                <Moon size={16} className="text-amber-600" />
              ) : (
                <Sun size={16} className="text-blue-600" />
              )}
              <span className="text-sm font-medium text-slate-700">
                {formatLeaveDate(item.date)}
              </span>
            </div>

            <div className="text-right">
              <span
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  isHalfDay
                    ? "bg-amber-50 text-amber-700"
                    : "bg-blue-50 text-blue-700"
                }`}
              >
                {item.dayType || FULL}
              </span>
              <p className="mt-1 text-xs text-slate-500">
                {isHalfDay ? "0.5 Day" : "1 Day"}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* =====================================================
   LEAVE DETAILS MODAL
===================================================== */

const LeaveDetailsModal = ({
  leave,
  panel,
  setPanel,
  rejectReason,
  setRejectReason,
  onApprove,
  onReject,
  onClose,
  actionLoading,
}) => {
  const bottomRef = useRef(null);
  const employee = leave.employeeId || {};
  const isPending = leave.status === "Pending";

  useEffect(() => {
    if (panel) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [panel]);

  const API_ORIGIN = api.defaults.baseURL.replace(/\/api\/?$/, "");

  const history = Array.isArray(leave.rejectionHistory)
    ? leave.rejectionHistory
    : [];
  const rejectionItems = history.length
    ? history
    : leave.rejectionReason
      ? [{ reason: leave.rejectionReason, rejectedAt: leave.rejectedAt }]
      : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !actionLoading) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800">Leave Details</h2>
            <p className="text-xs text-slate-500">Application information</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={actionLoading}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Employee information */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
            <div className="flex items-center gap-2">
              <UserRound size={18} className="text-indigo-600" />
              <h3 className="text-sm font-bold text-indigo-800">
                Employee Information
              </h3>
            </div>
            <p className="mt-3 font-semibold text-slate-800">
              {employee.name || "Unknown Employee"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Employee ID: {employee.empId || "N/A"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Email: {employee.email || "N/A"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Department: {employee.departmentId?.departmentName || "N/A"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Role: {employee.roleId?.roleName || "N/A"}
            </p>
          </div>

          {/* Status and category */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Leave Category</p>
              <h3 className="mt-1 text-lg font-bold text-slate-800">
                {getLeaveCategory(leave)}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {renderLeaveTitle(leave)}
              </p>
            </div>
            <LeaveStatusBadge status={leave.status} />
          </div>

          {/* Summary */}
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Start Date</p>
              <p className="mt-1 font-semibold text-slate-800">
                {formatLeaveDate(getStartDate(leave))}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">End Date</p>
              <p className="mt-1 font-semibold text-slate-800">
                {formatLeaveDate(getEndDate(leave))}
              </p>
            </div>
            <div className="rounded-xl bg-blue-50 p-3">
              <p className="text-xs text-blue-600">Total Leave Days</p>
              <p className="mt-1 text-xl font-bold text-blue-800">
                {formatDays(leave.totalDays)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Applied On</p>
              <p className="mt-1 font-semibold text-slate-800">
                {formatDate(leave.createdAt)}
              </p>
            </div>
          </div>

          {/* Leave type allocation */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Wallet size={17} className="text-blue-600" />
              <h3 className="text-sm font-bold text-slate-800">
                Leave Type Allocation
              </h3>
            </div>
            <LeaveTypeBreakdown leave={leave} />
            <div className="mt-3 flex items-center justify-between rounded-lg bg-blue-50 px-3 py-3">
              <span className="text-sm font-semibold text-blue-800">
                Total Allocated
              </span>
              <span className="text-sm font-bold text-blue-800">
                {formatDays(
                  getLeaveBreakdown(leave).reduce(
                    (sum, item) => sum + Number(item.days || 0),
                    0
                  )
                )}{" "}
                Days
              </span>
            </div>
          </div>

          {/* Daily breakdown */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <CalendarDays size={17} className="text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-800">
                Daily Breakdown
              </h3>
            </div>
            <DailyLeaveBreakdown leave={leave} />
            {getLeaveDates(leave).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-blue-700">
                  <Sun size={14} />
                  Full Day
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-700">
                  <Moon size={14} />
                  Half Day
                </span>
              </div>
            )}
          </div>

          {/* Reason */}
          <div>
            <p className="mb-2 text-sm font-semibold text-slate-700">Reason</p>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-600">
              {leave.reason || "No reason provided."}
            </div>
          </div>

          {/* Uploaded documents */}
          {Array.isArray(leave.documents) && leave.documents.length > 0 && (
            <div>
              <div className="mb-3 flex items-center gap-2">
                <FileText size={17} className="text-slate-600" />
                <p className="text-sm font-semibold text-slate-800">
                  Uploaded Documents
                </p>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                  {leave.documents.length}
                </span>
              </div>

              <div className="space-y-2">
                {leave.documents.map((doc, index) => (
                  <div
                    key={`${doc.fileUrl}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText size={20} className="shrink-0 text-blue-600" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {doc.fileName || `Document ${index + 1}`}
                        </p>
                        <p className="text-xs text-slate-500">
                          {doc.fileType || "File"}
                        </p>
                      </div>
                    </div>
                    <a
                      href={`${API_ORIGIN}${doc.fileUrl}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
                    >
                      View
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Approved information */}
          {leave.approvedAt && (
            <div className="rounded-xl border border-green-200 bg-green-50 p-3">
              <p className="text-sm font-semibold text-green-800">
                Approved On
              </p>
              <p className="mt-1 text-sm text-green-700">
                {formatDateTime(leave.approvedAt)}
              </p>
            </div>
          )}

          {/* Rejection history */}
          {rejectionItems.length > 0 && (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold text-red-700">
                  Rejection History
                </p>
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                  {rejectionItems.length}{" "}
                  {rejectionItems.length === 1 ? "Rejection" : "Rejections"}
                </span>
              </div>

              <div className="space-y-3">
                {rejectionItems.map((item, index) => {
                  const reason =
                    typeof item === "string"
                      ? item
                      : item.reason ||
                        item.rejectionReason ||
                        item.message ||
                        "No rejection reason provided.";
                  const rejectedAt =
                    typeof item === "object"
                      ? item.rejectedAt || item.createdAt
                      : null;

                  return (
                    <div
                      key={item._id || index}
                      className="rounded-xl border border-red-200 bg-red-50 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-red-800">
                          Rejection #{index + 1}
                        </p>
                        {rejectedAt && (
                          <p className="text-xs text-red-600">
                            {formatDateTime(rejectedAt)}
                          </p>
                        )}
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-red-700">
                        {reason}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pending actions */}
          {isPending && (
            <>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-semibold text-amber-800">
                  Awaiting Approval
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-700">
                  This employee's leave application is awaiting your decision.
                </p>
              </div>

              {!panel && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPanel("approve")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
                  >
                    <CheckCircle2 size={17} />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel("reject")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-100"
                  >
                    <XCircle size={17} />
                    Reject
                  </button>
                </div>
              )}

              {panel === "approve" && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-indigo-600">
                      <CheckCircle2 size={22} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-indigo-900">
                        Are you sure you want to approve?
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-indigo-800">
                        You are approving{" "}
                        <strong>{employee.name || "this employee"}</strong>'s{" "}
                        <strong>{renderLeaveTitle(leave)}</strong> request for{" "}
                        <strong>{formatDays(leave.totalDays)} day(s)</strong>.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex gap-3">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => setPanel(null)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={onApprove}
                      className="flex-1 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {actionLoading ? "Approving..." : "Yes, Approve"}
                    </button>
                  </div>
                </div>
              )}

              {panel === "reject" && (
                <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-red-500">
                      <AlertCircle size={22} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-red-800">
                        Reject this leave request
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-red-700">
                        Tell {employee.name || "the employee"} why this request
                        is being rejected.
                      </p>
                    </div>
                  </div>

                  <label
                    htmlFor="rejectReason"
                    className="mb-2 mt-4 block text-sm font-semibold text-slate-700"
                  >
                    Reason for rejection <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    id="rejectReason"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    rows={3}
                    maxLength={500}
                    disabled={actionLoading}
                    autoFocus
                    placeholder="Write the reason for rejecting this request..."
                    className="w-full resize-y rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 disabled:opacity-60"
                  />
                  <p className="mt-1 text-right text-xs text-slate-400">
                    {rejectReason.length}/500
                  </p>

                  <div className="mt-3 flex gap-3">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => {
                        setPanel(null);
                        setRejectReason("");
                      }}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={onReject}
                      disabled={!rejectReason.trim() || actionLoading}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Send size={16} />
                      {actionLoading ? "Submitting..." : "Submit Rejection"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <div ref={bottomRef} />
        </div>
      </div>
    </div>
  );
};

/* =====================================================
   YEARLY LEAVE SUMMARY
===================================================== */

const SUMMARY_ITEMS = [
  { key: "sickLeave", label: "Sick" },
  { key: "casualLeave", label: "Casual" },
  { key: "paidLeave", label: "Paid" },
  { key: "compOff", label: "Comp-Off" },
  { key: "unpaidLeave", label: "Unpaid" },
];

const YearlyLeaveSummary = ({ summary, loading }) => {
  const values = SUMMARY_ITEMS.map((item) => ({
    ...item,
    used: toNumber(summary?.[item.key]),
  }));
  const maxValue = Math.max(1, ...values.map((item) => item.used));

  return (
    <div className="min-w-0 self-start rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="mb-4">
        <h2 className="text-base font-bold text-slate-900">
          Days used this year
        </h2>
        {summary?.year && (
          <p className="mt-1 text-xs text-slate-500">Year: {summary.year}</p>
        )}
      </div>

      {loading ? (
        <div className="space-y-4 py-3">
          {[1, 2, 3, 4, 5].map((item) => (
            <div key={item} className="animate-pulse">
              <div className="h-3 w-full rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="mb-5 rounded-xl bg-indigo-50 p-4">
            <p className="text-xs font-medium text-indigo-600">
              Total approved leave days
            </p>
            <p className="mt-1 text-2xl font-bold text-indigo-800">
              {formatDays(summary?.totalLeaveDays)}
            </p>
          </div>

          <div className="space-y-4">
            {values.map((item) => (
              <div key={item.key} className="flex items-center gap-3">
                <span className="w-16 shrink-0 text-sm text-slate-700">
                  {item.label}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{
                      width: `${Math.round((item.used / maxValue) * 100)}%`,
                    }}
                  />
                </div>
                <span className="w-12 shrink-0 text-right text-xs tabular-nums text-slate-500">
                  {formatDays(item.used)}
                </span>
              </div>
            ))}
          </div>

          <p className="mt-4 text-xs text-slate-500">
            Approved leave days by type. These figures show actual usage, not
            leave allowances.
          </p>
        </>
      )}
    </div>
  );
};

/* =====================================================
   REQUEST LIST (Pending, Approved, Rejected)
===================================================== */

const STATUS_GROUPS = [
  { status: "Pending", border: "border-amber-300", head: "bg-amber-100 text-amber-900" },
  { status: "Approved", border: "border-green-200", head: "bg-green-50 text-green-800" },
  { status: "Rejected", border: "border-red-200", head: "bg-red-50 text-red-800" },
];

const LeaveRow = ({ req, onOpen }) => {
  const employee = req.employeeId || {};

  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
          {getInitials(employee.name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">
            {employee.name || "Unknown Employee"}
          </p>
          <p className="truncate text-xs text-slate-500">
            {getListLabel(req)}, {getRangeLabel(req)}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onOpen(req)}
        title="View Leave Details"
        aria-label={`View ${employee.name || "employee"}'s leave details`}
        className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600"
      >
        <Eye size={17} />
      </button>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {(req.status || "Pending") === "Pending" ? (
          <>
            <button
              type="button"
              onClick={() => onOpen(req, "approve")}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => onOpen(req, "reject")}
              className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              Reject
            </button>
          </>
        ) : (
          <LeaveStatusBadge status={req.status} />
        )}
      </div>
    </div>
  );
};

/* =====================================================
   MAIN PAGE
===================================================== */

const VIEW_TABS = [
  { value: "all", label: "All Leaves" },
  { value: "single", label: "Single Date" },
  { value: "range", label: "Date Range" },
  { value: "monthly", label: "Monthly" },
];

const filterInputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2d7a9c] focus:ring-2 focus:ring-sky-100";

const labelClass = "mb-1.5 block text-xs font-semibold text-slate-600";

const AllEmployeeLeaveReportsForHR = () => {
  const today = getTodayDate();
  const [currentYear] = useState(() => Number(getTodayDate().slice(0, 4)));

  const [requests, setRequests] = useState([]);
  const [summary, setSummary] = useState(null);

  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const [selectedId, setSelectedId] = useState(null);
  const [panel, setPanel] = useState(null);
  const [rejectReason, setRejectReason] = useState("");

  // FILTERS (default: every leave of every employee)
  const [leaveView, setLeaveView] = useState("all");
  const [selectedDate, setSelectedDate] = useState(today);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(5, 7));
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [selectedPeopleIds, setSelectedPeopleIds] = useState([]);
  const [withdrawalActionLoading, setWithdrawalActionLoading] = useState(null);

const withdrawalRequests = useMemo(
  () =>
    requests.filter(
      (request) =>
        request.status === "Approved" &&
        request.withdrawalStatus === "Pending"
    ),
  [requests]
);

const handleWithdrawalDecision = async (leaveRequestId, action) => {
  try {
    setWithdrawalActionLoading(leaveRequestId);

    const { data } = await api.patch(
      `${LEAVE_API}/${leaveRequestId}/withdrawal/${action}`
    );

    if (data.success) {
      toast.success(
        data.message ||
          `Withdrawal request ${action === "approve" ? "accepted" : "rejected"} successfully.`
      );

      setRequests((previous) =>
        previous.map((request) =>
          request._id === leaveRequestId
            ? { ...request, ...data.request }
            : request
        )
      );
    }
  } catch (error) {
    toast.error(
      error.response?.data?.message ||
        "Failed to process withdrawal request."
    );
  } finally {
    setWithdrawalActionLoading(null);
  }
};

  const selectedLeave = useMemo(
    () => requests.find((req) => req._id === selectedId) || null,
    [requests, selectedId]
  );

  // People options come from the employees who have leave requests
  const peopleOptions = useMemo(() => {
    const seen = new Map();

    requests.forEach((req) => {
      const employee = req.employeeId;
      const id = getEmployeeMongoId(employee);
      if (!id || seen.has(id)) return;

      seen.set(id, {
        id,
        name: employee?.name || "Unknown Employee",
        empId: employee?.empId || "",
      });
    });

    return [...seen.values()];
  }, [requests]);

  // Active date window for the chosen view (null = no date filter)
  const dateWindow = useMemo(() => {
    if (leaveView === "single") {
      return selectedDate ? { from: selectedDate, to: selectedDate } : null;
    }
    if (leaveView === "range") {
      return startDate && endDate ? { from: startDate, to: endDate } : null;
    }
    if (leaveView === "monthly") {
      return getMonthRange(selectedMonth, selectedYear);
    }
    return null;
  }, [leaveView, selectedDate, startDate, endDate, selectedMonth, selectedYear]);

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (
        selectedPeopleIds.length > 0 &&
        !selectedPeopleIds.includes(getEmployeeMongoId(req.employeeId))
      ) {
        return false;
      }

      if (!dateWindow) return true;

      // A request matches when at least one of its leave days is in the window
      return getLeaveDates(req).some((day) => {
        const key = getDateKey(day.date);
        return key && key >= dateWindow.from && key <= dateWindow.to;
      });
    });
  }, [requests, selectedPeopleIds, dateWindow]);

  const hasActiveFilters = leaveView !== "all" || selectedPeopleIds.length > 0;

  const resetFilters = () => {
    setLeaveView("all");
    setSelectedPeopleIds([]);
    setSelectedDate(today);
    setStartDate(today);
    setEndDate(today);
    setSelectedMonth(today.slice(5, 7));
    setSelectedYear(String(currentYear));
  };

  // Fetch all employee leave requests.
  const fetchLeaveRequests = async (showLoader = false) => {
    try {
      if (showLoader) setLoading(true);

      const response = await api.get(`${LEAVE_API}/all-employee-leaves`);

      setRequests(
        response.data?.success && Array.isArray(response.data.requests)
          ? response.data.requests
          : []
      );
    } catch (error) {
      console.error("Fetch employee leaves error:", error);
      toast.error(
        error.response?.data?.message ||
          "Unable to load employee leave requests."
      );
    } finally {
      setLoading(false);
    }
  };

  // Fetch current year approved leave summary.
  const fetchYearlySummary = async () => {
    try {
      setSummaryLoading(true);

      const response = await api.get(
        `${LEAVE_API}/employee/current-year-summary`
      );

      setSummary(
        response.data?.success ? response.data.data || null : null
      );
    } catch (error) {
      console.error("Fetch leave summary error:", error);
      toast.error(
        error.response?.data?.message ||
          "Unable to load yearly leave summary."
      );
    } finally {
      setSummaryLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaveRequests(true);
    fetchYearlySummary();
  }, []);

  const openDetails = (req, initialPanel = null) => {
    setSelectedId(req._id);
    setPanel(initialPanel);
    setRejectReason("");
  };

  const resetModal = () => {
    setSelectedId(null);
    setPanel(null);
    setRejectReason("");
  };

  const closeDetails = () => {
    if (!actionLoading) resetModal();
  };

  // Shared by approve and reject
  const submitDecision = async (action, body, successText, failText) => {
    if (!selectedLeave || actionLoading) return;

    try {
      setActionLoading(true);

      const response = await api.patch(
        `${LEAVE_API}/${selectedLeave._id}/${action}`,
        body
      );

      if (!response.data?.success) {
        throw new Error(response.data?.message || failText);
      }

      toast.success(response.data?.message || successText);
      resetModal();

      await Promise.all([fetchLeaveRequests(), fetchYearlySummary()]);
    } catch (error) {
      console.error(`${action} leave error:`, error);
      toast.error(
        error.response?.data?.message || error.message || failText
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleApprove = () =>
    submitDecision(
      "approve",
      undefined,
      "Leave request approved.",
      "Unable to approve leave request."
    );

  const handleReject = () => {
    if (!rejectReason.trim()) return;

    submitDecision(
      "reject",
      { rejectionReason: rejectReason.trim() },
      "Leave request rejected.",
      "Unable to reject leave request."
    );
  };

  return (
    <div className="min-w-0 space-y-5">
      {/* Banner */}
      <div className="rounded-2xl bg-[#2d7a9c] px-6 py-6 text-white">
        <h1 className="text-3xl font-bold leading-tight">Leaves</h1>
        <p className="mt-1 text-sm text-white/90">
          Requests, balances and who's away.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 sm:grid-cols-4">
            {VIEW_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setLeaveView(tab.value)}
                className={`rounded-lg px-3 py-3 text-sm font-semibold transition ${
                  leaveView === tab.value
                    ? "bg-white text-[#2d7a9c] shadow-sm"
                    : "text-slate-600 hover:bg-white/70"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {leaveView === "single" && (
            <div className="max-w-xs">
              <label htmlFor="leave-single-date" className={labelClass}>
                Select Date
              </label>
              <input
                id="leave-single-date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className={filterInputClass}
              />
            </div>
          )}

          {leaveView === "range" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="leave-start-date" className={labelClass}>
                  Start Date
                </label>
                <input
                  id="leave-start-date"
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={filterInputClass}
                />
              </div>
              <div>
                <label htmlFor="leave-end-date" className={labelClass}>
                  End Date
                </label>
                <input
                  id="leave-end-date"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={filterInputClass}
                />
              </div>
            </div>
          )}

          {leaveView === "monthly" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="leave-month" className={labelClass}>
                  Select Month
                </label>
                <select
                  id="leave-month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className={filterInputClass}
                >
                  {MONTH_NAMES.map((month, index) => (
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
                <label htmlFor="leave-year" className={labelClass}>
                  Select Year
                </label>
                <input
                  id="leave-year"
                  type="number"
                  min="2000"
                  max={currentYear + 1}
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className={filterInputClass}
                />
              </div>
            </div>
          )}

          <PeopleMultiSelect
            inputId="leave-people"
            people={peopleOptions}
            selectedIds={selectedPeopleIds}
            onChange={setSelectedPeopleIds}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <p>
              Showing{" "}
              <span className="font-semibold text-slate-700">
                {filteredRequests.length}
              </span>{" "}
              of {requests.length} leave request(s)
              {leaveView === "all" && selectedPeopleIds.length === 0
                ? " (all employees, all dates)"
                : ""}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Excel-style report */}
      <EmployeeSummaryTable
        requests={requests}
        view={leaveView}
        dateWindow={dateWindow}
        peopleIds={selectedPeopleIds}
      />

      <div className="grid min-w-0 gap-5 lg:grid-cols-[1.45fr_1fr]">
        {/* Leave requests */}
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              Leave requests
            </h2>
            <button
              type="button"
              onClick={() => fetchLeaveRequests(true)}
              disabled={loading}
              title="Refresh leave requests"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <RefreshCw size={17} className="animate-spin" />
              Loading leave requests...
            </div>
          ) : (
            <div className="space-y-4">
              {STATUS_GROUPS.map(({ status, border, head }) => {
                const list = filteredRequests.filter(
                  (req) => (req.status || "Pending") === status
                );

                return (
                  <section
                    key={status}
                    className={`overflow-hidden rounded-xl border ${border}`}
                  >
                    <h3
                      className={`flex justify-between px-4 py-2.5 text-sm font-bold ${head}`}
                    >
                      <span>{status}</span>
                      <span>{list.length}</span>
                    </h3>

                    <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto px-4">
                      {!list.length && (
                        <p className="py-4 text-center text-sm text-slate-400">
                          No {status.toLowerCase()} requests.
                        </p>
                      )}
                      {list.map((req) => (
                        <LeaveRow key={req._id} req={req} onOpen={openDetails} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

{/* Yearly summary + Withdrawal Requests */}
<div className="min-w-0 space-y-5">

  <YearlyLeaveSummary
    summary={summary}
    loading={summaryLoading}
  />

  {/* WITHDRAWAL REQUESTS */}
  <div className="min-w-0 self-start rounded-2xl border border-orange-200 bg-white p-5 sm:p-6">
    <div className="mb-4 flex items-center justify-between">
      <h3 className="text-base font-bold text-slate-900">
        Withdrawal Requests
      </h3>

      <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-semibold text-orange-700">
        {withdrawalRequests.length}
      </span>
    </div>

    {withdrawalRequests.length === 0 ? (
      <p className="py-5 text-center text-sm text-slate-500">
        No pending withdrawal requests.
      </p>
    ) : (
      <div className="space-y-4">
        {withdrawalRequests.map((request) => {
          const employee = request.employeeId || {};
          const isLoading = withdrawalActionLoading === request._id;

          return (
            <div key={request._id} className="rounded-xl border border-slate-200 p-4">
              <div className="mb-3">
                <p className="font-semibold text-slate-900">
                  {employee.name || "Unknown Employee"}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {getLeaveCategory(request)} · {getRangeLabel(request)}
                </p>
              </div>

              <div className="mb-4 rounded-lg bg-orange-50 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-orange-800">
                  Withdrawal Reason
                </p>
<p className="text-sm text-slate-700">
  {request.withdrawalReasons?.at(-1) || "No reason provided."}
</p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleWithdrawalDecision(request._id, "accept")}
                  className="flex-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                >
                  {isLoading ? "Processing..." : "Accept"}
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleWithdrawalDecision(request._id, "reject")}
                  className="flex-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </div>
          );
        })}
      </div>
    )}
  </div>
</div>
        
      </div>

      {/* Details popup */}
      {selectedLeave && (
        <LeaveDetailsModal
          leave={selectedLeave}
          panel={panel}
          setPanel={setPanel}
          rejectReason={rejectReason}
          setRejectReason={setRejectReason}
          onApprove={handleApprove}
          onReject={handleReject}
          onClose={closeDetails}
          actionLoading={actionLoading}
        />
      )}
    </div>
  );
};

export default AllEmployeeLeaveReportsForHR;