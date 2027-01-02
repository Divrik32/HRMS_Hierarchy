import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays, Clock, CheckCircle2, XCircle, AlertCircle, RefreshCw, Eye, X,
  Wallet, Sun, Moon, Users, FileText, Search, ChevronDown, Plus,
} from "lucide-react";
import api from "../../api/axios";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import { Download } from "lucide-react";

const statusConfig = {
  Pending: { color: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock },
  Approved: { color: "bg-green-50 text-green-700 border-green-200", icon: CheckCircle2 },
  Rejected: { color: "bg-red-50 text-red-700 border-red-200", icon: XCircle },
  Withdrawn: { color: "bg-slate-100 text-slate-600 border-slate-200", icon: AlertCircle },
};
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
  .map((label, i) => ({ value: i + 1, label }));

const dateOpts = { day: "2-digit", month: "short", year: "numeric" };
const formatDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", dateOpts) : "N/A");
const formatDateTime = (d) =>
  d ? new Date(d).toLocaleString("en-IN", { ...dateOpts, hour: "2-digit", minute: "2-digit" }) : "N/A";
const formatDays = (d) => {
  const v = Number(d || 0);
  return Number.isInteger(v) ? v : v.toFixed(1);
};
const dayText = (d) => `${formatDays(d)} ${Number(d) === 1 ? "Day" : "Days"}`;
const currentYM = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" })
    .format(new Date()).split("-").map(Number);
const toKey = (y, m) => `${y}-${String(m).padStart(2, "0")}`;

const getUnpaidDays = (balance, month, year) => {
  const key = toKey(year, month);
  return Number(
    balance?.unpaidLeavesByMonth?.find((i) => i.month === key)?.days ?? 0
  );
};

const getBreakdown = (l) => {
  if (l?.leaveBreakdown?.length) return l.leaveBreakdown;
  return l?.leaveType && Number(l.totalDays) > 0
    ? [{ leaveType: l.leaveType, days: Number(l.totalDays) }]
    : [];
};
const getDaily = (l) => (Array.isArray(l?.dailyBreakdown) ? l.dailyBreakdown : []);
const getCategory = (l) => l?.leaveCategory || (l?.isUnpaid ? "Unpaid Leave" : "Paid Leave");
const getTitle = (l) => {
  const b = getBreakdown(l);
  if (!b.length) return l?.leaveType || "Leave Request";
  return b.length === 1 ? b[0].leaveType : `${b.length} Leave Types`;
};

function StatusBadge({ status }) {
  const { color, icon: Icon } = statusConfig[status] || statusConfig.Pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${color}`}>
      <Icon size={14} />
      {status || "Pending"}
    </span>
  );
}

const field =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200";

/* ================= PEOPLE FILTER ================= */
function PeopleFilter({ people, selected, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const q = query.trim().toLowerCase();
  const matches = people.filter((p) =>
    `${p.name || ""} ${p.empId || ""}`.toLowerCase().includes(q)
  );
  const allChecked =
    matches.length > 0 && matches.every((p) => selected.includes(p._id));

  const toggle = (id) =>
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : [...selected, id]
    );

  const toggleAll = () => {
    const ids = matches.map((p) => p._id);
    onChange(
      allChecked
        ? selected.filter((x) => !ids.includes(x))
        : [...new Set([...selected, ...ids])]
    );
  };

  const row = "flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-sky-50";

  return (
    <div ref={ref} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <p className="mb-1.5 text-sm font-semibold text-slate-600">People</p>

      <div className="relative">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`${field} flex w-full items-center justify-between !rounded-xl !px-4 !py-3 font-semibold text-slate-800`}
        >
          {selected.length
            ? `${selected.length} ${selected.length === 1 ? "person" : "people"} selected`
            : "All people"}
          <ChevronDown size={18} className={open ? "rotate-180" : ""} />
        </button>

        {open && (
          <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-2xl">
            <div className="relative border-b border-slate-100 p-3">
              <Search size={17} className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search people"
                className={`${field} w-full !pl-10`}
              />
            </div>

            <label className={`${row} border-b border-slate-100 font-bold`}>
              <input type="checkbox" checked={allChecked} onChange={toggleAll} className="h-4 w-4 accent-sky-700" />
              {allChecked ? "Deselect all" : "Select all"}
            </label>

            <div className="max-h-64 overflow-y-auto">
              {matches.map((p) => (
                <label key={p._id} className={row}>
                  <input
                    type="checkbox"
                    checked={selected.includes(p._id)}
                    onChange={() => toggle(p._id)}
                    className="h-4 w-4 accent-sky-700"
                  />
                  <span className="flex-1 text-slate-800">{p.name || "Unknown Employee"}</span>
                  <span className="text-xs text-slate-400">{p.empId}</span>
                </label>
              ))}
              {!matches.length && <p className="p-4 text-sm text-slate-500">No people found.</p>}
            </div>
          </div>
        )}
      </div>

      {selected.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {people
            .filter((p) => selected.includes(p._id))
            .map((p) => (
              <span key={p._id} className="inline-flex items-center gap-2 rounded-full border border-cyan-200 bg-cyan-50 py-1 pl-3 pr-2 text-sm font-semibold text-slate-800">
                {p.name}
                <button type="button" aria-label={`Remove ${p.name}`} onClick={() => toggle(p._id)}>
                  <X size={14} />
                </button>
              </span>
            ))}
          <button type="button" onClick={() => onChange([])} className="px-2 text-sm text-slate-500 hover:text-rose-600">
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

/* ================= BALANCE CARD ================= */
function LeaveBalanceCard({
  leaveBalanceEmployees, balanceLoading, updatingBalance,
  editingBalance, editBalanceValue, setEditBalanceValue,
  openBalanceEditor, handleBalanceUpdate,
  unpaidEditorEmployeeId, setUnpaidEditorEmployeeId,
  unpaidDaysInput, setUnpaidDaysInput,
  openUnpaidEditor, handleUnpaidLeaveUpdate,
  selectedMonth, setSelectedMonth, selectedYear, setSelectedYear,
  months, years, getUnpaidDays, confirming,
}) {
  const [selected, setSelected] = useState([]);
  const people = leaveBalanceEmployees.map((i) => i.employee || {});
  const rows = selected.length
    ? leaveBalanceEmployees.filter((i) => selected.includes(i.employee?._id))
    : leaveBalanceEmployees;

  const [balanceFilterYear, setBalanceFilterYear] = useState(() => currentYM()[0]);
  const [balanceFilterMonth, setBalanceFilterMonth] = useState(() => currentYM()[1]);
  const handleExportExcel = () => {
  if (!rows.length) {
    toast.error("No employee data available to export.");
    return;
  }

  const employeeNames = rows.map(
    ({ employee }) => employee?.name || "Unknown Employee"
  );

  const reportScope = selected.length
    ? `Selected Employees (${rows.length})`
    : `All Employees (${rows.length})`;

  const data = [
    ["Employee Leave Balance Report"],
    ["Month", months[balanceFilterMonth - 1].label],
    ["Year", balanceFilterYear],
    ["Employee Selection", reportScope],
    ["Employee Names", employeeNames.join(", ")],
    [],
    [
      "Employee",
      "Employee ID",
      "Casual Leave",
      "Sick Leave",
      "Paid Leave",
      "Comp-Off",
      "Unpaid Leave",
    ],
    ...rows.map(({ employee = {}, leaveBalance = {} }) => [
      employee.name || "Unknown Employee",
      employee.empId || "N/A",
      Number(leaveBalance.casualLeave || 0),
      Number(leaveBalance.sickLeave || 0),
      Number(leaveBalance.paidLeave || 0),
      Number(leaveBalance.compOff || 0),
      getUnpaidDays(
        leaveBalance,
        balanceFilterMonth,
        balanceFilterYear
      ),
    ]),
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(data);

  worksheet["!cols"] = [
    { wch: 25 },
    { wch: 16 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
  ];

  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
  ];

  worksheet["!autofilter"] = {
    ref: `A7:G${data.length}`,
  };

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    worksheet,
    "Leave Balances"
  );

  XLSX.writeFile(
    workbook,
    `Employee_Leave_Balance_${months[balanceFilterMonth - 1].label}_${balanceFilterYear}.xlsx`
  );
};

  const exportLeaveBalances = () => {
    const exportRows = rows.map(({ employee = {}, leaveBalance = {} }) => ({
      Employee: employee.name || "Unknown Employee",
      "Employee ID": employee.empId || "N/A",
      "Casual Leave": Number(leaveBalance.casualLeave || 0),
      "Sick Leave": Number(leaveBalance.sickLeave || 0),
      "Paid Leave": Number(leaveBalance.paidLeave || 0),
      "Comp-Off": Number(leaveBalance.compOff || 0),
      "Unpaid Leave": getUnpaidDays(leaveBalance, balanceFilterMonth, balanceFilterYear),
    }));

    if (!exportRows.length) {
      toast.info("No employee leave balances to export.");
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    worksheet["!cols"] = [
      { wch: 28 }, { wch: 18 }, { wch: 16 }, { wch: 16 },
      { wch: 16 }, { wch: 14 }, { wch: 16 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Leave Balances");
    XLSX.writeFile(
      workbook,
      `Employee_Leave_Balances_${months[balanceFilterMonth - 1].label}_${balanceFilterYear}.xlsx`
    );
  };

  const closeUnpaid = () => {
    setUnpaidEditorEmployeeId(null);
    setUnpaidDaysInput("");
  };

  const active = leaveBalanceEmployees.find(
    (i) => i.employee?._id === unpaidEditorEmployeeId
  );

  const types = [
    ["casualLeave", "Casual Leave", "text-sky-800"],
    ["sickLeave", "Sick Leave", "text-rose-800"],
    ["paidLeave", "Paid Leave", "text-emerald-800"],
    ["compOff", "Comp-Off", "text-violet-800"],
  ];

  return (
    <section className="rounded-3xl border border-slate-200 bg-white shadow-[0_20px_50px_-20px_rgba(15,42,67,0.35)]">
      <div className="rounded-t-3xl border-b border-slate-200 bg-gradient-to-r from-white to-sky-50 p-5">
        <h2 className="font-serif text-xl font-bold text-[#0b2f45]">Employee Leave Balances</h2>
        <p className="mb-4 text-sm text-slate-600">
          Click a balance to update it. {rows.length} of {leaveBalanceEmployees.length} employee(s).
        </p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_180px_130px_auto] md:items-end">
          <PeopleFilter people={people} selected={selected} onChange={setSelected} />
          <label className="text-sm font-semibold text-slate-600">
            Month
            <select value={balanceFilterMonth} onChange={(e) => setBalanceFilterMonth(Number(e.target.value))} className={`${field} mt-1 w-full !rounded-xl !py-3`}>
              {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-600">
            Year
            <select value={balanceFilterYear} onChange={(e) => setBalanceFilterYear(Number(e.target.value))} className={`${field} mt-1 w-full !rounded-xl !py-3`}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <button
  type="button"
  onClick={handleExportExcel}
  disabled={balanceLoading || !rows.length}
  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#14506f] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0b2f45] disabled:cursor-not-allowed disabled:opacity-50"
>
  <Download size={17} />
  Export Excel
</button>
        </div>
      </div>

      {balanceLoading ? (
        <p className="flex justify-center gap-3 py-16 text-sm text-slate-500">
          <RefreshCw size={20} className="animate-spin text-sky-600" />
          Loading employee leave balances...
        </p>
      ) : !rows.length ? (
        <p className="py-16 text-center text-sm text-slate-500">No employee leave balances found.</p>
      ) : (
        <div className="max-h-[600px] overflow-auto rounded-b-3xl">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">
              <tr>
                {["Employee", ...types.map((t) => t[1]), "Unpaid Leave"].map((h) => (
                  <th key={h} className="px-5 py-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ employee = {}, leaveBalance }) => {
                const balance = leaveBalance || {};
                const id = employee._id;
                return (
                  <tr key={id} className="align-middle hover:bg-sky-50/50">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14506f] font-bold text-white">
                          {(employee.name || "?").charAt(0).toUpperCase()}
                        </span>
                        <div>
                          <p className="font-semibold text-[#0b2f45]">{employee.name || "Unknown Employee"}</p>
                          <p className="text-xs text-slate-500">{employee.empId || "N/A"}</p>
                          <p className="text-xs text-slate-500">{employee.departmentId?.departmentName || "N/A"}</p>
                        </div>
                      </div>
                    </td>

                    {types.map(([key, label, tone]) => (
                      <td key={key} className="px-5 py-4">
                        {editingBalance?.employeeId === id && editingBalance?.field === key ? (
                          <input
                            type="number" min="0" step="0.5" autoFocus
                            aria-label={label}
                            value={editBalanceValue}
                            disabled={updatingBalance}
                            onChange={(e) => setEditBalanceValue(e.target.value)}
                            onBlur={() => handleBalanceUpdate(id, key, editBalanceValue)}
                            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                            className={`${field} w-24`}
                          />
                        ) : (
                          <button
                            type="button"
                            title={`Edit ${label}`}
                            disabled={updatingBalance}
                            onClick={() => openBalanceEditor(id, key, balance[key])}
                            className={`text-sm font-semibold hover:underline disabled:opacity-50 ${tone}`}
                          >
                            {formatDays(balance[key])}
                          </button>
                        )}
                      </td>
                    ))}

                    <td className="px-5 py-4">
                      <div className="flex items-center gap-4">
                        <span className="w-8 text-sm font-semibold text-orange-700">
                          {formatDays(getUnpaidDays(balance, balanceFilterMonth, balanceFilterYear))}
                        </span>
                        <button
                          type="button"
                          title="Add unpaid leave"
                          onClick={() => openUnpaidEditor(id, balanceFilterMonth, balanceFilterYear)}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-[#14506f] transition hover:border-[#14506f] hover:bg-[#14506f] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400"
                        >
                          <Plus size={13} />
                          Add
                        </button>
                      </div>

                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {active && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Add Unpaid Leave" className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white shadow-2xl">
            <fieldset disabled={confirming || updatingBalance}>
              <div className="flex items-start justify-between bg-gradient-to-r from-[#0b2f45] to-[#14506f] p-5 text-white">
                <div>
                  <h3 className="font-serif text-xl font-bold">Add Unpaid Leave</h3>
                  <p className="text-sm text-sky-100">{active.employee.name} {active.employee.empId}</p>
                </div>
                <button type="button" aria-label="Close" onClick={closeUnpaid}><X size={20} /></button>
              </div>
              <div className="space-y-4 p-5">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-600">
                    Month
                    <select value={selectedMonth} onChange={(e) => setSelectedMonth(Number(e.target.value))} className={`${field} mt-1 w-full`}>
                      {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    Year
                    <select value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))} className={`${field} mt-1 w-full`}>
                      {years.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-orange-50 p-4 ring-1 ring-orange-200">
                  <span className="text-sm text-slate-600">Existing unpaid leave</span>
                  <b className="text-xl text-orange-700">{formatDays(getUnpaidDays(active.leaveBalance, selectedMonth, selectedYear))} days</b>
                </div>
<label className="block text-xs font-semibold text-slate-600">
  Days to add / deduct
  <input type="number" step="0.5" autoFocus value={unpaidDaysInput} onChange={(e) => setUnpaidDaysInput(e.target.value)} placeholder="e.g. 3.5 or -3.5" className={`${field} mt-1 w-full`} />
  <span className="mt-1 block text-[11px] font-normal text-slate-500">
    Positive value adds unpaid leave; negative value deducts unpaid leave.
  </span>
</label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={closeUnpaid} className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700">Cancel</button>
                  <button type="button" onClick={() => handleUnpaidLeaveUpdate(active.employee._id, active.leaveBalance || {})} className="rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60">
                    {updatingBalance ? "Updating..." : "Add Unpaid Leave"}
                  </button>
                </div>
              </div>
            </fieldset>
          </div>
        </div>
      )}
    </section>
  );
}

/* ================= TOAST CONFIRM ================= */
const askUnpaidConfirm = ({ period, existing, value }) =>
  new Promise((resolve) => {
    let accepted = false;
    toast(
      ({ closeToast }) => (
        <div className="w-full">
          <p className="font-serif text-base font-bold text-[#0b2f45]">Add unpaid leave?</p>
          <p className="text-xs text-slate-500">{period}</p>
          <div className="my-3 grid grid-cols-3 gap-2 text-center">
            {[
              ["Existing", formatDays(existing), "bg-slate-100 text-slate-700"],
              ["Adding", `+${formatDays(value)}`, "bg-orange-50 text-orange-700"],
              ["New total", formatDays(existing + value), "bg-orange-600 text-white"],
            ].map(([label, days, tone]) => (
              <div key={label} className={`rounded-xl p-2 ${tone}`}>
                <p className="text-lg font-bold">{days}</p>
                <p className="text-[11px]">{label}</p>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeToast} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
            <button type="button" onClick={() => { accepted = true; closeToast(); }} className="rounded-lg bg-[#14506f] px-4 py-2 text-xs font-bold text-white">Yes, add</button>
          </div>
        </div>
      ),
      {
        toastId: "unpaid-confirm",
        position: "top-center",
        autoClose: false,
        closeOnClick: false,
        closeButton: false,
        draggable: false,
        onClose: () => resolve(accepted),
      }
    );
  });

/* ================= DETAILS MODAL ================= */
function LeaveDetails({ leave, onClose }) {
  const emp = leave.employeeId || {};
  const daily = getDaily(leave);
  const box = "rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm";
  const info = [
    ["Employee ID", emp.empId], ["Email", emp.email],
    ["Department", emp.departmentId?.departmentName], ["Role", emp.roleId?.roleName],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between bg-[#0b2f45] p-5 text-white">
          <h2 className="font-serif text-lg font-bold">Leave Details</h2>
          <button type="button" aria-label="Close" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="space-y-4 p-5">
          <div className={box}>
            <p className="font-bold">{emp.name || "Unknown Employee"}</p>
            {info.map(([k, v]) => <p key={k} className="text-xs text-slate-600">{k}: {v || "N/A"}</p>)}
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-bold">{getCategory(leave)}</p>
              <p className="text-sm text-slate-500">{getTitle(leave)}</p>
            </div>
            <StatusBadge status={leave.status} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["Start Date", formatDate(leave.startDate)], ["End Date", formatDate(leave.endDate)],
              ["Total Leave Days", formatDays(leave.totalDays)], ["Applied On", formatDate(leave.createdAt)],
            ].map(([k, v]) => (
              <div key={k} className={box}><p className="text-xs text-slate-500">{k}</p><b>{v}</b></div>
            ))}
          </div>

          <h3 className="flex items-center gap-2 text-sm font-bold"><Wallet size={16} />Leave Type Allocation</h3>
          {getBreakdown(leave).map((i, n) => (
            <p key={n} className={`${box} flex justify-between`}><span>{i.leaveType}</span><b>{dayText(i.days)}</b></p>
          ))}
          {!getBreakdown(leave).length && <p className="text-sm text-slate-500">No leave type breakdown available.</p>}
          <p className="flex justify-between rounded-lg bg-blue-50 p-3 text-sm font-bold text-blue-800">
            <span>Total Allocated</span>
            <span>{formatDays(getBreakdown(leave).reduce((s, i) => s + Number(i.days || 0), 0))} Days</span>
          </p>

          <h3 className="flex items-center gap-2 text-sm font-bold"><CalendarDays size={16} />Daily Breakdown</h3>
          {daily.map((i, n) => {
            const half = i.dayType === "Half Day";
            const Icon = half ? Moon : Sun;
            return (
              <div key={n} className={`${box} flex items-center justify-between`}>
                <span className="flex items-center gap-2">
                  <Icon size={16} className={half ? "text-amber-600" : "text-blue-600"} />{formatDate(i.date)}
                </span>
                <span className="text-xs">{i.dayType || "Full Day"}, {dayText(i.days)}</span>
              </div>
            );
          })}
          {!daily.length && <p className="text-sm text-slate-500">Daily breakdown is not available for this request.</p>}

          <div className={box}><p className="font-semibold">Reason</p>{leave.reason || "No reason provided."}</div>
          {leave.rejectionReason && (
            <div className={`${box} !bg-red-50 text-red-700`}><p className="font-semibold">Rejection Reason</p>{leave.rejectionReason}</div>
          )}
          {leave.approvedAt && <p className={`${box} !bg-green-50 text-green-800`}>Approved On: {formatDateTime(leave.approvedAt)}</p>}
          {leave.rejectedAt && <p className={`${box} !bg-red-50 text-red-800`}>Rejected On: {formatDateTime(leave.rejectedAt)}</p>}
          {leave.status === "Pending" && <p className={`${box} !bg-amber-50 text-amber-800`}>This employee's leave application is awaiting approval.</p>}
          {leave.status === "Withdrawn" && <p className={box}>This leave application has been withdrawn.</p>}
        </div>
      </div>
    </div>
  );
}

/* ================= MAIN PAGE ================= */
export default function AllEmployeeLeaves() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPeople, setSelectedPeople] = useState([]);
  const [statusFilter, setStatusFilter] = useState("All");
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [leaveBalanceEmployees, setLeaveBalanceEmployees] = useState([]);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => currentYM()[1]);
  const [selectedYear, setSelectedYear] = useState(() => currentYM()[0]);
  const [editingBalance, setEditingBalance] = useState(null);
  const [editBalanceValue, setEditBalanceValue] = useState("");
  const [unpaidEditorEmployeeId, setUnpaidEditorEmployeeId] = useState(null);
  const [unpaidDaysInput, setUnpaidDaysInput] = useState("");
  const [updatingBalance, setUpdatingBalance] = useState(false);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => () => toast.dismiss("unpaid-confirm"), []);
  const years = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - i);

  const load = useCallback(async (url, key, setData, setBusy, what) => {
    try {
      setBusy(true);
      const { data } = await api.get(url);
      if (data.success) setData(data[key] || []);
      else toast.error(data.message || `Failed to load ${what}.`);
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.message || `Unable to load ${what}.`);
    } finally {
      setBusy(false);
    }
  }, []);

  const fetchRequests = useCallback(
    () => load("/leaves/super-admin/all-employee-leaves", "requests", setRequests, setLoading, "employee leave records"),
    [load]
  );
  const fetchBalances = useCallback(
    () => load("/leaves/super-admin/all-employee-leave-balances", "employees", setLeaveBalanceEmployees, setBalanceLoading, "employee leave balances"),
    [load]
  );

  useEffect(() => {
    fetchRequests();
    fetchBalances();
  }, [fetchRequests, fetchBalances]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchRequests(), fetchBalances()]);
    setRefreshing(false);
  };

  const saveToServer = async (body, success, failure) => {
    try {
      setUpdatingBalance(true);
      const { data } = await api.put("/leaves/update-employee-leave-balance", body);
      if (data.success) {
        setLeaveBalanceEmployees((prev) =>
          prev.map((i) => (i.employee._id === body.employeeId ? { ...i, leaveBalance: data.data } : i))
        );
        toast.success(success);
        return true;
      }
    } catch (error) {
      console.error(error);
      toast.error(error.response?.data?.message || failure);
    } finally {
      setUpdatingBalance(false);
    }
    return false;
  };

  const openBalanceEditor = (employeeId, field, value) => {
    setEditingBalance({ employeeId, field });
    setEditBalanceValue(String(value ?? 0));
  };

  const handleBalanceUpdate = async (employeeId, field, input) => {
    if (!employeeId || !field) return;
    const value = Number(input);
    if (input === "" || !Number.isFinite(value)) {
      toast.error("Please enter a valid number.");
      return;
    }
    await saveToServer({ employeeId, field, value }, "Leave balance updated successfully.", "Failed to update leave balance.");
    setEditingBalance(null);
    setEditBalanceValue("");
  };

  const openUnpaidEditor = (employeeId, month, year) => {
    setUnpaidEditorEmployeeId(employeeId);
    setSelectedMonth(month);
    setSelectedYear(year);
    setUnpaidDaysInput("");
  };

  const handleUnpaidLeaveUpdate = async (employeeId, balance) => {
    const value = Number(unpaidDaysInput);
    if (unpaidDaysInput === "" || !Number.isFinite(value) || value === 0) {
  toast.error("Please enter a valid non-zero number of unpaid leave days.");
  return;
}
    const existing = getUnpaidDays(balance, selectedMonth, selectedYear);
    const period = `${months[selectedMonth - 1].label} ${selectedYear}`;
    setConfirming(true);
    const ok = await askUnpaidConfirm({ period, existing, value });
    setConfirming(false);
    if (!ok) return;
    const saved = await saveToServer(
  { employeeId, field: "unpaidLeavesByMonth", month: toKey(selectedYear, selectedMonth), value },
  value > 0 ? "Unpaid leave added successfully." : "Unpaid leave deducted successfully.",
  "Failed to update unpaid leave."
);
    if (saved) {
      setUnpaidEditorEmployeeId(null);
      setUnpaidDaysInput("");
    }
  };

  const recordPeople = useMemo(() => {
    const map = new Map();
    requests.forEach((r) => r.employeeId?._id && map.set(r.employeeId._id, r.employeeId));
    return [...map.values()].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [requests]);

  const filtered = useMemo(
    () => requests.filter((r) =>
      (!selectedPeople.length || selectedPeople.includes(r.employeeId?._id)) &&
      (statusFilter === "All" || r.status === statusFilter)
    ),
    [requests, selectedPeople, statusFilter]
  );

  const count = (s) => requests.filter((r) => r.status === s).length;
  const cards = [
    ["Total Applications", requests.length, FileText, "bg-sky-50 text-sky-700"],
    ["Pending", count("Pending"), Clock, "bg-amber-50 text-amber-600"],
    ["Approved", count("Approved"), CheckCircle2, "bg-green-50 text-green-600"],
    ["Rejected", count("Rejected"), XCircle, "bg-red-50 text-red-600"],
  ];
  const panel = "rounded-3xl border border-slate-200 bg-white shadow-[0_20px_50px_-20px_rgba(15,42,67,0.35)]";

  const viewButton = (leave) => (
    <button type="button" title="View Leave Details" onClick={() => setSelectedLeave(leave)} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800">
      <Eye size={15} />View
    </button>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-white to-sky-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#0b2f45] via-[#14506f] to-[#348aaf] p-6 text-white shadow-xl">
          <div>
            <h1 className="flex items-center gap-3 font-serif text-3xl font-bold"><Users size={28} />All Employee Leaves</h1>
            <p className="mt-2 text-sm text-sky-100">View leave applications submitted by employees in this company.</p>
          </div>
          <button type="button" onClick={handleRefresh} disabled={loading || refreshing} className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-5 py-3 text-sm font-bold hover:bg-white/25 disabled:opacity-60">
            <RefreshCw size={16} className={loading || refreshing ? "animate-spin" : ""} />Refresh
          </button>
        </header>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {cards.map(([label, value, Icon, tone]) => (
            <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className={`rounded-xl p-2.5 ${tone}`}><Icon size={20} /></span>
                <b className="font-serif text-3xl text-[#0b2f45]">{value}</b>
              </div>
              <p className="mt-3 text-sm text-slate-500">{label}</p>
            </div>
          ))}
        </div>

        <LeaveBalanceCard
          {...{
            leaveBalanceEmployees, balanceLoading, updatingBalance,
            editingBalance, editBalanceValue, setEditBalanceValue,
            openBalanceEditor, handleBalanceUpdate,
            unpaidEditorEmployeeId, setUnpaidEditorEmployeeId,
            unpaidDaysInput, setUnpaidDaysInput,
            openUnpaidEditor, handleUnpaidLeaveUpdate,
            selectedMonth, setSelectedMonth, selectedYear, setSelectedYear,
            months, years, getUnpaidDays, confirming,
          }}
        />

        <section className={panel}>
          <div className="space-y-4 rounded-t-3xl border-b border-slate-200 bg-gradient-to-r from-white to-sky-50 p-5">
            <h2 className="font-serif text-xl font-bold text-[#0b2f45]">Employee Leave Records</h2>
            <PeopleFilter people={recordPeople} selected={selectedPeople} onChange={setSelectedPeople} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">Showing <b>{filtered.length}</b> of {requests.length} leave request(s)</p>
              <div className="flex gap-2">
                <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm">
                  <option value="All">All Status</option>
                  {Object.keys(statusConfig).map((s) => <option key={s}>{s}</option>)}
                </select>
                <button type="button" onClick={() => { setSelectedPeople([]); setStatusFilter("All"); }} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600">
                  Reset filters
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <p className="py-20 text-center text-sm text-slate-500">Loading employee leave records...</p>
          ) : !filtered.length ? (
            <p className="py-20 text-center text-sm text-slate-500">No Employee Leave Records</p>
          ) : (
            <>
              <div className="hidden max-h-[600px] overflow-auto rounded-b-3xl md:block">
                <table className="w-full min-w-[1150px] text-left text-sm">
                  <thead className="sticky top-0 bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">
                    <tr>
                      {["Employee", "Department", "Leave Details", "Duration", "Total Days", "Applied On", "Status", "Action"].map((h) => <th key={h} className="px-5 py-4">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((l) => {
                      const e = l.employeeId || {};
                      return (
                        <tr key={l._id} className="align-middle hover:bg-sky-50/50">
                          <td className="px-5 py-4"><p className="font-semibold text-[#0b2f45]">{e.name || "Unknown Employee"}</p><p className="text-xs text-slate-500">{e.empId || "N/A"}</p><p className="text-xs text-slate-500">{e.email}</p></td>
                          <td className="px-5 py-4">{e.departmentId?.departmentName || "N/A"}<p className="text-xs text-slate-500">{e.roleId?.roleName || "N/A"}</p></td>
                          <td className="px-5 py-4"><p className="font-semibold text-[#0b2f45]">{getTitle(l)}</p><p className="text-xs text-slate-500">{getCategory(l)}</p>{getBreakdown(l).length > 1 && <p className="text-xs text-slate-500">{getBreakdown(l).length} types allocated</p>}</td>
                          <td className="px-5 py-4">{formatDate(l.startDate)}<p className="text-xs text-slate-500">to {formatDate(l.endDate)}</p></td>
                          <td className="px-5 py-4 font-semibold">{formatDays(l.totalDays)} days{getDaily(l).some((i) => i.dayType === "Half Day") && <p className="text-xs text-amber-600">Includes Half Day</p>}</td>
                          <td className="px-5 py-4">{formatDate(l.createdAt)}</td>
                          <td className="px-5 py-4"><StatusBadge status={l.status} /></td>
                          <td className="px-5 py-4">{viewButton(l)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 p-4 md:hidden">
                {filtered.map((l) => (
                  <div key={l._id} className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
                    <div className="flex justify-between gap-2"><b>{l.employeeId?.name || "Unknown Employee"}</b><StatusBadge status={l.status} /></div>
                    <p className="text-xs text-slate-500">{l.employeeId?.empId || "N/A"}, {l.employeeId?.departmentId?.departmentName || "N/A"}</p>
                    <p>{getTitle(l)} ({getCategory(l)})</p>
                    <p>{formatDate(l.startDate)} to {formatDate(l.endDate)}, {formatDays(l.totalDays)} days</p>
                    <p className="text-xs text-slate-500">Applied on {formatDate(l.createdAt)}</p>
                    {viewButton(l)}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {selectedLeave && <LeaveDetails leave={selectedLeave} onClose={() => setSelectedLeave(null)} />}
      </div>
    </div>
  );
}