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

const MONTH_NAMES = [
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
];

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const formatDays = (days) => {
  const value = Number(toNumber(days).toFixed(2));
  return Number.isInteger(value) ? value : value.toFixed(1);
};

const formatDate = (date) => {
  if (!date) return "N/A";

  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "N/A";

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatDateTime = (date) => {
  if (!date) return "N/A";

  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "N/A";

  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

// Leave dates are stored at UTC midnight.
const formatLeaveDate = (date, withYear = true) => {
  if (!date) return "N/A";

  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "N/A";

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
};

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
    ? [...leave.leaveDates].sort(
        (a, b) => new Date(a.date) - new Date(b.date)
      )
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
    items.push({
      leaveType: leave?.leaveType || "Paid Leave",
      days: paidDays,
    });
  }

  if (unpaidDays > 0) {
    items.push({
      leaveType: "Unpaid Leave",
      days: unpaidDays,
    });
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

  if (paidDays > 0 && unpaidDays > 0) {
    return `${short} + Unpaid leave`;
  }

  if (unpaidDays > 0) return "Unpaid leave";

  return `${short} leave`;
};

const getRangeLabel = (leave) => {
  const start = formatLeaveDate(getStartDate(leave), false);
  const end = formatLeaveDate(getEndDate(leave), false);
  const days = toNumber(leave?.totalDays);

  const dayText = `${formatDays(days)} ${days === 1 ? "day" : "days"}`;

  if (start === "N/A") return `${dayText}`;

  return start === end
    ? `${start} (${dayText})`
    : `${start} to ${end} (${dayText})`;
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
            {formatDays(item.days)}{" "}
            {Number(item.days) === 1 ? "Day" : "Days"}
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
      bottomRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [panel]);
  const API_ORIGIN = api.defaults.baseURL.replace(/\/api\/?$/, "");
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
            <h2 className="text-lg font-bold text-slate-800">
              Leave Details
            </h2>
            <p className="text-xs text-slate-500">
              Application information
            </p>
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
            <p className="mb-2 text-sm font-semibold text-slate-700">
              Reason
            </p>

            <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-600">
              {leave.reason || "No reason provided."}
            </div>
          </div>

{/* Uploaded Documents */}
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
            <FileText
              size={20}
              className="shrink-0 text-blue-600"
            />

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


{/* Rejection History */}
{(() => {
  const history = Array.isArray(leave.rejectionHistory)
    ? leave.rejectionHistory
    : [];

  const rejectionItems = history.length
    ? history
    : leave.rejectionReason
      ? [{
          reason: leave.rejectionReason,
          rejectedAt: leave.rejectedAt,
        }]
      : [];

  if (!rejectionItems.length) return null;

  return (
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
          const rejectionReason =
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
                {rejectionReason}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
})()}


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
                        <strong>
                          {formatDays(leave.totalDays)} day(s)
                        </strong>.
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
                    Reason for rejection{" "}
                    <span className="text-rose-500">*</span>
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
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Days used this year
          </h2>

          {summary?.year && (
            <p className="mt-1 text-xs text-slate-500">
              Year: {summary.year}
            </p>
          )}
        </div>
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
            {values.map((item) => {
              const pct = Math.round((item.used / maxValue) * 100);

              return (
                <div key={item.key} className="flex items-center gap-3">
                  <span className="w-16 shrink-0 text-sm text-slate-700">
                    {item.label}
                  </span>

                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <span className="w-12 shrink-0 text-right text-xs tabular-nums text-slate-500">
                    {formatDays(item.used)}
                  </span>
                </div>
              );
            })}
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
  const [selectedMonth, setSelectedMonth] = useState(
    String(Number(today.slice(5, 7))).padStart(2, "0")
  );
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [selectedPeopleIds, setSelectedPeopleIds] = useState([]);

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
    setSelectedMonth(String(Number(today.slice(5, 7))).padStart(2, "0"));
    setSelectedYear(String(currentYear));
  };

  // Fetch all employee leave requests.
  const fetchLeaveRequests = async (showLoader = false) => {
    try {
      if (showLoader) setLoading(true);

      const response = await api.get(
        `${LEAVE_API}/all-employee-leaves`
      );

      if (response.data?.success) {
        setRequests(
          Array.isArray(response.data.requests)
            ? response.data.requests
            : []
        );
      } else {
        setRequests([]);
      }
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

      if (response.data?.success) {
        setSummary(response.data.data || null);
      } else {
        setSummary(null);
      }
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

  const closeDetails = () => {
    if (actionLoading) return;

    setSelectedId(null);
    setPanel(null);
    setRejectReason("");
  };

  // Approve API
  const handleApprove = async () => {
    if (!selectedLeave || actionLoading) return;

    try {
      setActionLoading(true);

      const response = await api.patch(
        `${LEAVE_API}/${selectedLeave._id}/approve`
      );

      if (!response.data?.success) {
        throw new Error(
          response.data?.message || "Unable to approve leave request."
        );
      }

      toast.success(
        response.data?.message || "Leave request approved."
      );

      setSelectedId(null);
      setPanel(null);
      setRejectReason("");

      await Promise.all([
        fetchLeaveRequests(),
        fetchYearlySummary(),
      ]);
    } catch (error) {
      console.error("Approve leave error:", error);

      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Unable to approve leave request."
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Reject API
  const handleReject = async () => {
    if (!selectedLeave || !rejectReason.trim() || actionLoading) return;

    try {
      setActionLoading(true);

      const response = await api.patch(
        `${LEAVE_API}/${selectedLeave._id}/reject`,
        {
          rejectionReason: rejectReason.trim(),
        }
      );

      if (!response.data?.success) {
        throw new Error(
          response.data?.message || "Unable to reject leave request."
        );
      }

      toast.success(
        response.data?.message || "Leave request rejected."
      );

      setSelectedId(null);
      setPanel(null);
      setRejectReason("");

      await Promise.all([
        fetchLeaveRequests(),
        fetchYearlySummary(),
      ]);
    } catch (error) {
      console.error("Reject leave error:", error);

      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Unable to reject leave request."
      );
    } finally {
      setActionLoading(false);
    }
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
          {/* Tabs */}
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

          {/* Single date */}
          {leaveView === "single" && (
            <div className="max-w-xs">
              <label
                htmlFor="leave-single-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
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

          {/* Date range */}
          {leaveView === "range" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="leave-start-date"
                  className="mb-1.5 block text-xs font-semibold text-slate-600"
                >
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
                <label
                  htmlFor="leave-end-date"
                  className="mb-1.5 block text-xs font-semibold text-slate-600"
                >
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

          {/* Monthly */}
          {leaveView === "monthly" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="leave-month"
                  className="mb-1.5 block text-xs font-semibold text-slate-600"
                >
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
                <label
                  htmlFor="leave-year"
                  className="mb-1.5 block text-xs font-semibold text-slate-600"
                >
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

          {/* People */}
          <PeopleMultiSelect
            inputId="leave-people"
            people={peopleOptions}
            selectedIds={selectedPeopleIds}
            onChange={setSelectedPeopleIds}
          />

          {/* Result line */}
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
              <RefreshCw
                size={16}
                className={loading ? "animate-spin" : ""}
              />
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <RefreshCw size={17} className="animate-spin" />
              Loading leave requests...
            </div>
          ) : filteredRequests.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">
              {requests.length === 0
                ? "No leave requests."
                : "No leave requests match the selected filters."}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredRequests.map((req) => {
                const employee = req.employeeId || {};

                return (
                  <div
                    key={req._id}
                    className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-3"
                  >
                    {/* Employee */}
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

                    {/* View details */}
                    <button
                      type="button"
                      onClick={() => openDetails(req)}
                      title="View Leave Details"
                      aria-label={`View ${employee.name || "employee"}'s leave details`}
                      className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600"
                    >
                      <Eye size={17} />
                    </button>

                    {/* Actions */}
                    <div className="flex items-center justify-end gap-2">
                      {req.status === "Pending" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openDetails(req, "approve")}
                            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                          >
                            Approve
                          </button>

                          <button
                            type="button"
                            onClick={() => openDetails(req, "reject")}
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
              })}
            </div>
          )}
        </div>

        {/* Yearly summary */}
        <YearlyLeaveSummary
          summary={summary}
          loading={summaryLoading}
        />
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