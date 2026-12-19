import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import gsap from "gsap";
import {
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  UserRound,
  ShieldCheck,
  Eye,
  X,
  CalendarDays,
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Users,
} from "lucide-react";
import api from "../../api/axios";
import { toast } from "react-toastify";

/* =========================================================
   Helpers
   ========================================================= */
const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const formatMinutes = (value) => {
  if (value == null) return "—";
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return "—";
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return hours ? `${hours}h ${remaining}m` : `${remaining}m`;
};

// YYYY-MM-DD in IST
const toDateKey = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
};

const getTodayKey = () => toDateKey(new Date());

const getYesterdayKey = () => {
  const date = new Date(`${getTodayKey()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

const formatDateKey = (key) => {
  if (!key) return "—";
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

// Add / subtract days on a YYYY-MM-DD key
const addDaysToKey = (key, days) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

// Monday of the week that contains the given date key (week = Mon–Sun)
const getWeekStartKey = (key) => {
  const date = new Date(`${key}T00:00:00Z`);
  const diff = (date.getUTCDay() + 6) % 7;
  return addDaysToKey(key, -diff);
};

/* Gold star burst fired from an element (used on Approve) */
const burstGlitter = (el) => {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const colors = ["#fde68a", "#fbbf24", "#ffffff", "#fcd34d", "#34d399"];
  const star =
    "polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)";

  const ring = document.createElement("span");
  Object.assign(ring.style, {
    position: "fixed", left: `${cx}px`, top: `${cy}px`, width: "20px", height: "20px",
    marginLeft: "-10px", marginTop: "-10px", borderRadius: "9999px",
    border: "2px solid #fde68a", pointerEvents: "none", zIndex: 9999,
  });
  document.body.appendChild(ring);
  gsap.fromTo(ring, { scale: 0.4, opacity: 0.9 }, {
    scale: 6, opacity: 0, duration: 0.7, ease: "power2.out", onComplete: () => ring.remove(),
  });

  for (let i = 0; i < 30; i++) {
    const s = document.createElement("span");
    const size = 7 + Math.random() * 11;
    Object.assign(s.style, {
      position: "fixed", left: `${cx - size / 2}px`, top: `${cy - size / 2}px`,
      width: `${size}px`, height: `${size}px`, background: colors[i % colors.length],
      clipPath: star, pointerEvents: "none", zIndex: 9999,
      filter: "drop-shadow(0 0 4px rgba(253,230,138,0.9))",
    });
    document.body.appendChild(s);
    const angle = Math.random() * Math.PI * 2;
    const dist = 60 + Math.random() * 110;
    gsap.fromTo(
      s,
      { x: 0, y: 0, scale: 0, rotation: 0, opacity: 1 },
      {
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist + 24,
        scale: 1,
        rotation: Math.random() * 400 - 200,
        opacity: 0,
        duration: 0.9 + Math.random() * 0.7,
        ease: "power3.out",
        onComplete: () => s.remove(),
      }
    );
  }
};

const headings = [
  "Employee", "Role", "Date", "Task Type", "Project", "Task / Module", "Description",
  "Estimated", "Start Time", "Break Details", "End Time", "Working Time",
  "Employee Justification", "Efficiency", "Action",
];

const listHeadings = ["Employee", "Role", "Date", "Status", "Action"];

const getApprovalRowClass = (item) =>
  Number(item.resubmissionCount || 0) > 0
    ? "bg-purple-50 hover:bg-purple-100"
    : "bg-yellow-50 hover:bg-yellow-100";

/* =========================================================
   Employee multi-select (only employees with escalations)
   ========================================================= */
function EmployeeMultiSelect({ options, selectedIds, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef(null);

  // Close on outside click / Esc
  useEffect(() => {
    if (!open) return undefined;

    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter(
      (o) =>
        o.name.toLowerCase().includes(term) || o.empId.toLowerCase().includes(term)
    );
  }, [options, query]);

  const allVisibleChecked =
    filtered.length > 0 && filtered.every((o) => selectedIds.includes(o.id));

  const toggleOne = (id) => {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id]
    );
  };

  const toggleAll = () => {
    if (allVisibleChecked) {
      const visible = new Set(filtered.map((o) => o.id));
      onChange(selectedIds.filter((id) => !visible.has(id)));
    } else {
      onChange([...new Set([...selectedIds, ...filtered.map((o) => o.id)])]);
    }
  };

  const label =
    selectedIds.length === 0
      ? "All people"
      : selectedIds.length === 1
      ? options.find((o) => o.id === selectedIds[0])?.name || "1 person selected"
      : `${selectedIds.length} people selected`;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex h-[50px] w-full items-center justify-between gap-2 rounded-xl bg-white px-4 text-left text-sm font-semibold text-slate-800 outline-none transition focus-visible:ring-2 focus-visible:ring-amber-300 ${
          open ? "ring-2 ring-amber-300" : "ring-1 ring-white/40"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Users size={16} className="shrink-0 text-[#14506f]" />
          <span className="truncate">{label}</span>
        </span>
        <ChevronDown
          size={18}
          className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl bg-white shadow-[0_20px_40px_-12px_rgba(7,26,40,0.55)] ring-1 ring-slate-200"
          >
            {/* dropdown search */}
            <div className="border-b border-slate-100 p-2.5">
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search people"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                />
              </div>
            </div>

            {/* select all */}
            <label className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-4 py-2.5 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={allVisibleChecked}
                onChange={toggleAll}
                className="h-4 w-4 rounded border-slate-300 accent-[#14506f]"
              />
              <span className="text-sm font-bold text-slate-800">Select all</span>
              <span className="ml-auto text-xs text-slate-400">{filtered.length}</span>
            </label>

            {/* list */}
            <ul role="listbox" aria-multiselectable="true" className="max-h-60 overflow-y-auto py-1">
              {filtered.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-slate-500">
                  No matching employee
                </li>
              )}

              {filtered.map((o) => {
                const checked = selectedIds.includes(o.id);
                return (
                  <li key={o.id} role="option" aria-selected={checked}>
                    <label
                      className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors hover:bg-sky-50 ${
                        checked ? "bg-sky-50/70" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOne(o.id)}
                        className="h-4 w-4 rounded border-slate-300 accent-[#14506f]"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-800">
                        {o.name}
                      </span>
                      <span className="shrink-0 text-xs font-medium text-slate-400">
                        {o.empId}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* =========================================================
   Page
   ========================================================= */
export default function TimesheetApprovals() {
  const reduce = useReducedMotion();

  const today = getTodayKey();
  const currentWeekStart = getWeekStartKey(today);

  const [timesheets, setTimesheets] = useState([]);
  const [escalatedTimesheets, setEscalatedTimesheets] = useState([]);
  const [escalatedLoading, setEscalatedLoading] = useState(false);
  const [escalatedError, setEscalatedError] = useState("");
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionId, setActionId] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  // Date range (default: yesterday)
  const [startDate, setStartDate] = useState(getYesterdayKey());
  const [endDate, setEndDate] = useState(getYesterdayKey());

  // Escalated filters — blank dates mean all dates, empty selection means all people
  const [escalatedStartDate, setEscalatedStartDate] = useState("");
  const [escalatedEndDate, setEscalatedEndDate] = useState("");
  const [escalatedSelectedIds, setEscalatedSelectedIds] = useState([]);

  // Popup: selected employee id + which list it came from
  const [viewEmployeeId, setViewEmployeeId] = useState("");
  const [viewIsEscalated, setViewIsEscalated] = useState(false);

  // Reject modal
  const [selectedTimesheet, setSelectedTimesheet] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [showRejectModal, setShowRejectModal] = useState(false);

  const loadApprovals = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setInitialLoading(true);

    setError("");

    try {
      const response = await api.get("/timesheets/approval");
      setTimesheets(response.data?.timesheets || []);
    } catch (err) {
      setError(
        err.response?.data?.message || err.message || "Failed to load timesheet approvals."
      );
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadEscalatedTimesheets = useCallback(async () => {
    setEscalatedLoading(true);
    setEscalatedError("");

    try {
      const response = await api.get("/timesheets/escalated");
      setEscalatedTimesheets(response.data?.timesheets || []);
    } catch (err) {
      setEscalatedError(
        err.response?.data?.message ||
          err.message ||
          "Failed to load escalated timesheets."
      );
    } finally {
      setEscalatedLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  useEffect(() => {
    loadEscalatedTimesheets();
  }, [loadEscalatedTimesheets]);

  /* ---------- Date handlers (main list) ---------- */
  const handleStartDateChange = (value) => {
    setStartDate(value);
    if (value && endDate && value > endDate) setEndDate(value);
  };

  const handleEndDateChange = (value) => {
    setEndDate(value);
    if (value && startDate && value < startDate) setStartDate(value);
  };

  /* ---------- Date handlers (escalated) ---------- */
  const handleEscalatedStartDateChange = (value) => {
    setEscalatedStartDate(value);
    if (value && escalatedEndDate && value > escalatedEndDate) setEscalatedEndDate(value);
  };

  const handleEscalatedEndDateChange = (value) => {
    setEscalatedEndDate(value);
    if (value && escalatedStartDate && value < escalatedStartDate) setEscalatedStartDate(value);
  };

  const clearEscalatedDates = () => {
    setEscalatedStartDate("");
    setEscalatedEndDate("");
  };

  const clearEscalatedPeople = () => setEscalatedSelectedIds([]);

  /* ---------- Week (Mon–Sun) selector ---------- */
  const applyEscalatedWeek = (mondayKey) => {
    setEscalatedStartDate(mondayKey);
    setEscalatedEndDate(addDaysToKey(mondayKey, 6));
  };

  const weekBase = escalatedStartDate ? getWeekStartKey(escalatedStartDate) : currentWeekStart;

  const activeWeekStart =
    escalatedStartDate &&
    escalatedEndDate &&
    getWeekStartKey(escalatedStartDate) === escalatedStartDate &&
    addDaysToKey(escalatedStartDate, 6) === escalatedEndDate
      ? escalatedStartDate
      : "";

  const canGoNextWeek = weekBase < currentWeekStart;

  const shiftEscalatedWeek = (direction) =>
    applyEscalatedWeek(addDaysToKey(weekBase, 7 * direction));

  /* ---------- Pending + completed timesheets in selected date range ---------- */
  const pendingInRange = useMemo(
    () =>
      timesheets.filter((item) => {
        const status = item.approvalStatus || "Pending";
        if (item.taskStatus !== "Completed" || status !== "Pending") return false;

        const dateKey = toDateKey(item.date);
        if (!dateKey) return false;

        return (!startDate || dateKey >= startDate) && (!endDate || dateKey <= endDate);
      }),
    [timesheets, startDate, endDate]
  );

  /* ---------- Group by employee ---------- */
  const employeeGroups = useMemo(() => {
    const map = new Map();

    pendingInRange.forEach((item) => {
      const employee = typeof item.employeeId === "object" ? item.employeeId : {};
      const key = employee?._id || String(item.employeeId || "unknown");

      if (!map.has(key)) {
        map.set(key, {
          id: key,
          employee,
          role:
            typeof employee?.roleId === "object" ? employee.roleId?.roleName || "—" : "—",
          items: [],
        });
      }

      map.get(key).items.push(item);
    });

    return [...map.values()]
      .map((group) => {
        const items = [...group.items].sort(
          (a, b) => new Date(a.date) - new Date(b.date)
        );
        const dateKeys = items.map((i) => toDateKey(i.date)).filter(Boolean);

        return {
          ...group,
          items,
          firstDate: dateKeys[0] || "",
          lastDate: dateKeys[dateKeys.length - 1] || "",
          hasUpdated: items.some((i) => Number(i.resubmissionCount || 0) > 0),
        };
      })
      .sort((a, b) =>
        String(a.employee?.name || "").localeCompare(String(b.employee?.name || ""))
      );
  }, [pendingInRange]);

  /* ---------- Search (employee list only) ---------- */
  const visibleGroups = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return employeeGroups;

    return employeeGroups.filter((group) =>
      [group.employee?.name, group.employee?.empId, group.role]
        .some((value) => String(value || "").toLowerCase().includes(term)) ||
      group.items.some((item) =>
        [
          item.task,
          item.description,
          item.taskType,
          typeof item.projectId === "object" ? item.projectId?.projectName : "",
        ].some((value) => String(value || "").toLowerCase().includes(term))
      )
    );
  }, [employeeGroups, search]);

  /* ---------- Escalated: people who actually have escalations ---------- */
  const escalatedEmployeeOptions = useMemo(() => {
    const map = new Map();

    escalatedTimesheets.forEach((item) => {
      const employee = typeof item.employeeId === "object" ? item.employeeId : {};
      const id = employee?._id || String(item.employeeId || "unknown");

      if (!map.has(id)) {
        map.set(id, {
          id,
          name: employee?.name || "Unknown",
          empId: employee?.empId || "—",
        });
      }
    });

    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [escalatedTimesheets]);

  // Drop selections for employees who no longer have escalations
  useEffect(() => {
    const valid = new Set(escalatedEmployeeOptions.map((o) => o.id));
    setEscalatedSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [escalatedEmployeeOptions]);

  /* ---------- Escalated groups (filtered by people + dates) ---------- */
  const escalatedGroups = useMemo(() => {
    const filtered = escalatedTimesheets.filter((item) => {
      const dateKey = toDateKey(item.date);
      if (!dateKey) return false;

      const matchesDate =
        (!escalatedStartDate || dateKey >= escalatedStartDate) &&
        (!escalatedEndDate || dateKey <= escalatedEndDate);

      const employee = typeof item.employeeId === "object" ? item.employeeId : {};
      const id = employee?._id || String(item.employeeId || "unknown");
      const matchesPeople =
        escalatedSelectedIds.length === 0 || escalatedSelectedIds.includes(id);

      return matchesDate && matchesPeople;
    });

    const map = new Map();

    filtered.forEach((item) => {
      const employee = typeof item.employeeId === "object" ? item.employeeId : {};
      const key = employee?._id || String(item.employeeId || "unknown");

      if (!map.has(key)) {
        map.set(key, {
          id: key,
          employee,
          role:
            typeof employee?.roleId === "object" ? employee.roleId?.roleName || "—" : "—",
          items: [],
          isEscalated: true,
        });
      }

      map.get(key).items.push(item);
    });

    return [...map.values()]
      .map((group) => {
        const items = [...group.items].sort((a, b) => new Date(a.date) - new Date(b.date));
        const dateKeys = items.map((item) => toDateKey(item.date)).filter(Boolean);

        return {
          ...group,
          items,
          firstDate: dateKeys[0] || "",
          lastDate: dateKeys[dateKeys.length - 1] || "",
        };
      })
      .sort((a, b) =>
        String(a.employee?.name || "").localeCompare(String(b.employee?.name || ""))
      );
  }, [escalatedTimesheets, escalatedStartDate, escalatedEndDate, escalatedSelectedIds]);

  const escalatedCount = escalatedGroups.reduce((sum, g) => sum + g.items.length, 0);
  const hasEscalatedFilters =
    escalatedSelectedIds.length > 0 || Boolean(escalatedStartDate || escalatedEndDate);

  const viewGroup = useMemo(
    () =>
      (viewIsEscalated ? escalatedGroups : employeeGroups).find(
        (group) => group.id === viewEmployeeId
      ) || null,
    [employeeGroups, escalatedGroups, viewEmployeeId, viewIsEscalated]
  );

  const openView = (id, escalated) => {
    setViewIsEscalated(escalated);
    setViewEmployeeId(id);
  };

  // Close popup automatically when the employee has no more pending timesheets
  useEffect(() => {
    if (viewEmployeeId && !initialLoading && !refreshing && !escalatedLoading && !viewGroup) {
      setViewEmployeeId("");
    }
  }, [viewEmployeeId, viewGroup, initialLoading, refreshing, escalatedLoading]);

  // Esc closes the popup (when reject modal is not open)
  useEffect(() => {
    if (!viewEmployeeId || showRejectModal) return undefined;

    const onKeyDown = (e) => {
      if (e.key === "Escape") setViewEmployeeId("");
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewEmployeeId, showRejectModal]);

  /* ---------- Actions ---------- */
  const handleApprove = (item, btn) => {
    const toastId = `approve-${item._id}`;

    // Prevent duplicate confirmation toasts
    if (toast.isActive(toastId)) return;

    toast(
      ({ closeToast }) => (
        <div className="min-w-[270px]">
          <p className="mb-1 font-semibold text-slate-800">
            Are you sure you want to approve?
          </p>

          <p className="mb-3 text-sm text-slate-600">
            Approve the timesheet of {item.employeeId?.name || "this employee"}?
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeToast}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={async () => {
                closeToast();

                burstGlitter(btn);
                setActionId(item._id);

                try {
                  await api.patch(`/timesheets/${item._id}/audit`, {
                    approvalStatus: "Approved",
                  });

                  toast.success("Timesheet approved successfully.");
                  await Promise.all([loadApprovals(true), loadEscalatedTimesheets()]);
                } catch (err) {
                  toast.error(
                    err.response?.data?.message || "Failed to approve timesheet."
                  );
                } finally {
                  setActionId("");
                }
              }}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Yes, Approve
            </button>
          </div>
        </div>
      ),
      {
        toastId,
        position: "top-center",
        autoClose: false,
        closeOnClick: false,
        closeButton: false,
        draggable: false,
      }
    );
  };

  const openRejectModal = (item) => {
    setSelectedTimesheet(item);
    setRejectionReason("");
    setShowRejectModal(true);
  };

  const closeRejectModal = () => {
    setShowRejectModal(false);
    setSelectedTimesheet(null);
    setRejectionReason("");
  };

  const handleReject = async (event) => {
    event.preventDefault();

    if (!rejectionReason.trim()) {
      toast.error("Please enter a rejection reason.");
      return;
    }
    if (!selectedTimesheet?._id) return;

    setActionId(selectedTimesheet._id);

    try {
      await api.patch(`/timesheets/${selectedTimesheet._id}/audit`, {
        approvalStatus: "Rejected",
        rejectionReason: rejectionReason.trim(),
      });

      toast.success("Timesheet rejected.");
      closeRejectModal();
      await Promise.all([loadApprovals(true), loadEscalatedTimesheets()]);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to reject timesheet.");
    } finally {
      setActionId("");
    }
  };

  const dateRangeLabel =
    startDate === endDate
      ? formatDateKey(startDate)
      : `${formatDateKey(startDate)} – ${formatDateKey(endDate)}`;

  if (initialLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-3 text-slate-600">
        <RefreshCw className="animate-spin text-sky-600" />
        Loading approval records...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-white to-sky-50 p-4 sm:p-6 lg:p-8">
      <style>{`
        @keyframes tsShimmer { 0% { transform: translateX(-130%) skewX(-20deg); } 100% { transform: translateX(260%) skewX(-20deg); } }
        @keyframes tsGoldFlow { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
        @media (prefers-reduced-motion: reduce) { .ts-anim { animation: none !important; } }
      `}</style>

      <motion.div
        className="mx-auto max-w-7xl space-y-6"
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      >
        {/* ================= HERO ================= */}
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b2f45] via-[#14506f] to-[#348aaf] p-6 text-white shadow-[0_20px_50px_-15px_rgba(11,47,69,0.6)] sm:p-8">
          <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div>
              <p className="text-sm font-medium text-amber-200">Employee Workspace</p>
              <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">
                Timesheet Approvals
              </h1>
              <p className="mt-2 max-w-xl text-sm text-sky-100">
                Review completed timesheets submitted by your child and grandchild role employees.
              </p>
            </div>

            {/* DATE RANGE */}
            <div className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/20 backdrop-blur-sm">
              <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-200">
                <CalendarDays size={14} />
                Timesheet Date Range
              </p>

              <div className="flex flex-col gap-3 sm:flex-row">
                <div>
                  <label
                    htmlFor="ts-start-date"
                    className="mb-1 block text-xs font-medium text-sky-100"
                  >
                    Start Date
                  </label>
                  <input
                    id="ts-start-date"
                    type="date"
                    value={startDate}
                    max={today}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="w-full rounded-lg border border-white/30 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-amber-300"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ts-end-date"
                    className="mb-1 block text-xs font-medium text-sky-100"
                  >
                    End Date
                  </label>
                  <input
                    id="ts-end-date"
                    type="date"
                    value={endDate}
                    min={startDate}
                    max={today}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className="w-full rounded-lg border border-white/30 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-amber-300"
                  />
                </div>
              </div>
            </div>
          </div>

          <div
            className="ts-anim absolute inset-x-0 bottom-0 h-1 bg-[length:200%_100%] [animation:tsGoldFlow_4s_linear_infinite]"
            style={{
              backgroundImage: "linear-gradient(90deg,#b45309,#fde68a,#f59e0b,#fef3c7,#b45309)",
            }}
          />
        </header>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ================= EMPLOYEE LIST ================= */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_20px_50px_-20px_rgba(15,42,67,0.35)]">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 bg-gradient-to-r from-white to-sky-50/60 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#0b2f45]">Employee Timesheets</h2>
              <p className="mt-1 text-sm text-slate-600">
                {visibleGroups.length} employee(s) with{" "}
                {visibleGroups.reduce((sum, g) => sum + g.items.length, 0)} timesheet(s) waiting
                for your decision · {dateRangeLabel}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search employee or task..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200 sm:w-72"
                />
              </div>

              <button
                type="button"
                onClick={() => loadApprovals(true)}
                disabled={refreshing}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
                Refresh
              </button>
            </div>
          </div>

          {visibleGroups.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="px-5 py-20 text-center"
            >
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <ShieldCheck size={26} />
              </div>
              <h3 className="font-serif text-lg font-bold text-[#0b2f45]">No pending approvals</h3>
              <p className="mt-1 text-sm text-slate-600">
                No pending timesheets found for {dateRangeLabel}.
              </p>
            </motion.div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm text-slate-800">
                <thead className="bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">
                  <tr>
                    {listHeadings.map((h) => (
                      <th key={h} className="whitespace-nowrap px-5 py-4 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200">
                  <AnimatePresence initial={false}>
                    {visibleGroups.map((group, index) => (
                      <motion.tr
                        key={group.id}
                        layout="position"
                        initial={reduce ? false : { opacity: 0, x: -16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 24 }}
                        transition={{ duration: 0.35, delay: Math.min(index, 12) * 0.04 }}
                        className={`${
                          group.hasUpdated
                            ? "bg-purple-50 hover:bg-purple-100"
                            : "bg-yellow-50 hover:bg-yellow-100"
                        } align-middle transition-colors`}
                      >
                        {/* EMPLOYEE */}
                        <td className="whitespace-nowrap px-5 py-4 shadow-[inset_4px_0_0_0_#f59e0b]">
                          <div className="flex items-center gap-3">
                            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#0b2f45] to-[#348aaf] text-white ring-2 ring-amber-300">
                              <UserRound size={19} />
                            </div>
                            <div>
                              <p className="font-semibold text-[#0b2f45]">
                                {group.employee?.name || "Unknown"}
                              </p>
                              <p className="text-xs text-slate-600">
                                {group.employee?.empId || "—"}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* ROLE */}
                        <td className="px-5 py-4">{group.role}</td>

                        {/* DATE */}
                        <td className="whitespace-nowrap px-5 py-4 font-medium">
                          {group.firstDate === group.lastDate
                            ? formatDateKey(group.firstDate)
                            : `${formatDateKey(group.firstDate)} – ${formatDateKey(group.lastDate)}`}
                          <p className="mt-0.5 text-xs font-normal text-slate-500">
                            {group.items.length} timesheet{group.items.length === 1 ? "" : "s"}
                          </p>
                        </td>

                        {/* STATUS (always Pending) */}
                        <td className="px-5 py-4">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            Pending
                          </span>
                        </td>

                        {/* ACTION (always View) */}
                        <td className="px-5 py-4">
                          <motion.button
                            type="button"
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => openView(group.id, false)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#14506f] bg-white px-4 py-2 text-xs font-semibold text-[#0b2f45] shadow-sm hover:bg-sky-50"
                          >
                            <Eye size={14} />
                            View
                          </motion.button>
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* ================= ESCALATED TIMESHEETS =================
            Hidden completely when there are no escalated timesheets at all */}
        {escalatedError && escalatedTimesheets.length === 0 && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800">
            {escalatedError}
          </div>
        )}

        {escalatedTimesheets.length > 0 && (
          <section className="overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-[0_20px_50px_-20px_rgba(180,83,9,0.35)]">
            {/* ---- Title bar ---- */}
            <div className="flex items-center justify-between gap-4 border-b border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 px-5 py-4 sm:px-6">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-[0_8px_18px_-6px_rgba(245,158,11,0.9)]">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h2 className="font-serif text-xl font-bold text-[#0b2f45]">
                    Escalated Timesheets
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-600">
                    {escalatedGroups.length} employee{escalatedGroups.length === 1 ? "" : "s"} with{" "}
                    {escalatedCount} escalated timesheet{escalatedCount === 1 ? "" : "s"} waiting
                    for your decision
                  </p>
                </div>
              </div>

              <span className="hidden shrink-0 items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-sm font-bold text-amber-800 shadow-sm ring-1 ring-amber-300 sm:inline-flex">
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                {escalatedCount}
              </span>
            </div>

            {/* ---- Filters ---- */}
            <div className="relative bg-gradient-to-br from-[#0b2f45] via-[#14506f] to-[#2b7a9c] p-5 text-white sm:p-6">
              <div className="grid grid-cols-1 items-start gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_300px]">
                {/* PEOPLE */}
                <div className="min-w-0">
                  <p className="mb-2 flex h-6 items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-200">
                    <Users size={14} />
                    People
                  </p>
                  <EmployeeMultiSelect
                    options={escalatedEmployeeOptions}
                    selectedIds={escalatedSelectedIds}
                    onChange={setEscalatedSelectedIds}
                  />
                </div>

                {/* DATE RANGE */}
                <div className="min-w-0">
                  <div className="mb-2 flex h-6 items-center justify-between">
                    <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-200">
                      <CalendarDays size={14} />
                      Date Range
                    </p>

                    <button
                      type="button"
                      onClick={clearEscalatedDates}
                      disabled={!escalatedStartDate && !escalatedEndDate}
                      className="rounded-md px-2 py-0.5 text-xs font-semibold text-sky-100 underline-offset-2 transition hover:text-white hover:underline disabled:cursor-not-allowed disabled:opacity-40 disabled:no-underline"
                    >
                      Clear dates
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="relative min-w-0">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                        From
                      </span>
                      <input
                        id="esc-start-date"
                        aria-label="Start date"
                        type="date"
                        value={escalatedStartDate}
                        onChange={(e) => handleEscalatedStartDateChange(e.target.value)}
                        className="h-[50px] w-full min-w-0 rounded-xl border-0 bg-white pl-12 pr-2 text-sm text-slate-800 outline-none ring-1 ring-white/40 focus:ring-2 focus:ring-amber-300"
                      />
                    </div>

                    <div className="relative min-w-0">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                        To
                      </span>
                      <input
                        id="esc-end-date"
                        aria-label="End date"
                        type="date"
                        value={escalatedEndDate}
                        min={escalatedStartDate || undefined}
                        onChange={(e) => handleEscalatedEndDateChange(e.target.value)}
                        className="h-[50px] w-full min-w-0 rounded-xl border-0 bg-white pl-9 pr-2 text-sm text-slate-800 outline-none ring-1 ring-white/40 focus:ring-2 focus:ring-amber-300"
                      />
                    </div>
                  </div>
                </div>

                {/* WEEK (Mon–Sun) */}
                <div className="min-w-0">
                  <div className="mb-2 flex h-6 items-center justify-between">
                    <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-200">
                      <CalendarDays size={14} />
                      Week
                    </p>

                    <div className="flex gap-1.5">
                      {[
                        { label: "This week", key: currentWeekStart },
                        { label: "Last week", key: addDaysToKey(currentWeekStart, -7) },
                      ].map((chip) => {
                        const active = activeWeekStart === chip.key;
                        return (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => applyEscalatedWeek(chip.key)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                              active
                                ? "bg-amber-300 text-[#0b2f45]"
                                : "bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25"
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex h-[50px] items-center justify-between gap-1 rounded-xl bg-white px-1.5 ring-1 ring-white/40">
                    <button
                      type="button"
                      onClick={() => shiftEscalatedWeek(-1)}
                      aria-label="Previous week"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#14506f] transition hover:bg-sky-50"
                    >
                      <ChevronLeft size={18} />
                    </button>

                    <div className="min-w-0 text-center leading-tight">
                      {activeWeekStart ? (
                        <>
                          <p className="truncate text-sm font-bold text-slate-800">
                            {formatDateKey(activeWeekStart)} – {formatDateKey(addDaysToKey(activeWeekStart, 6))}
                          </p>
                          <p className="text-[11px] font-medium text-amber-700">
                            {activeWeekStart === currentWeekStart ? "This week" : "Mon – Sun"}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm font-medium text-slate-500">Pick a Mon – Sun week</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => shiftEscalatedWeek(1)}
                      disabled={!canGoNextWeek}
                      aria-label="Next week"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#14506f] transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </div>
              </div>

              {/* SELECTED PEOPLE PILLS + CLEAR */}
              <AnimatePresence initial={false}>
                {escalatedSelectedIds.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/15 pt-4">
                      <AnimatePresence initial={false}>
                        {escalatedSelectedIds.map((id) => {
                          const person = escalatedEmployeeOptions.find((o) => o.id === id);
                          if (!person) return null;
                          return (
                            <motion.span
                              key={id}
                              layout
                              initial={{ opacity: 0, scale: 0.85 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.85 }}
                              transition={{ duration: 0.15 }}
                              className="inline-flex items-center gap-2 rounded-full bg-amber-100 py-1.5 pl-3.5 pr-2 text-sm font-semibold text-amber-900 ring-1 ring-amber-300"
                            >
                              {person.name}
                              <button
                                type="button"
                                onClick={() =>
                                  setEscalatedSelectedIds((prev) => prev.filter((x) => x !== id))
                                }
                                aria-label={`Remove ${person.name}`}
                                className="flex h-5 w-5 items-center justify-center rounded-full text-amber-800 transition hover:bg-amber-300/70"
                              >
                                <X size={13} />
                              </button>
                            </motion.span>
                          );
                        })}
                      </AnimatePresence>

                      <button
                        type="button"
                        onClick={clearEscalatedPeople}
                        className="ml-auto rounded-xl border border-white/40 px-5 py-2 text-sm font-semibold text-white transition hover:bg-white/15"
                      >
                        Clear
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <span
                className="ts-anim absolute inset-x-0 bottom-0 h-0.5 bg-[length:200%_100%] [animation:tsGoldFlow_4s_linear_infinite]"
                style={{
                  backgroundImage:
                    "linear-gradient(90deg,#b45309,#fde68a,#f59e0b,#fef3c7,#b45309)",
                }}
              />
            </div>

            {/* ---- Error (when data exists but a refresh failed) ---- */}
            {escalatedError && (
              <div className="m-5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800">
                {escalatedError}
              </div>
            )}

            {/* ---- Table / empty / loading ---- */}
            {escalatedLoading ? (
              <div className="flex items-center justify-center gap-3 px-5 py-16 text-slate-600">
                <RefreshCw className="animate-spin text-amber-600" />
                Loading escalated timesheets...
              </div>
            ) : escalatedGroups.length === 0 ? (
              <div className="px-5 py-14 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                  <Search size={24} />
                </div>
                <h3 className="font-serif text-lg font-bold text-[#0b2f45]">
                  No escalated timesheets match
                </h3>
                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
                  Try a different person, week or date range
                  {hasEscalatedFilters ? ", or clear the filters to see everything." : "."}
                </p>

                {hasEscalatedFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      clearEscalatedDates();
                      clearEscalatedPeople();
                    }}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#14506f] bg-white px-4 py-2 text-sm font-semibold text-[#0b2f45] hover:bg-sky-50"
                  >
                    <X size={14} />
                    Clear all filters
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm text-slate-800">
                  <thead className="bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">
                    <tr>
                      {listHeadings.map((heading) => (
                        <th key={heading} className="whitespace-nowrap px-5 py-4 font-semibold">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-amber-100">
                    <AnimatePresence initial={false}>
                      {escalatedGroups.map((group, index) => (
                        <motion.tr
                          key={group.id}
                          layout="position"
                          initial={reduce ? false : { opacity: 0, x: -16 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 24 }}
                          transition={{ duration: 0.35, delay: Math.min(index, 12) * 0.04 }}
                          className="bg-orange-50/60 align-middle transition-colors hover:bg-orange-100/80"
                        >
                          {/* EMPLOYEE */}
                          <td className="whitespace-nowrap px-5 py-4 shadow-[inset_4px_0_0_0_#f97316]">
                            <div className="flex items-center gap-3">
                              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#0b2f45] to-[#348aaf] text-white ring-2 ring-amber-300">
                                <UserRound size={19} />
                              </div>

                              <div>
                                <p className="font-semibold text-[#0b2f45]">
                                  {group.employee?.name || "Unknown"}
                                </p>
                                <p className="text-xs text-slate-600">
                                  {group.employee?.empId || "—"}
                                </p>
                              </div>
                            </div>
                          </td>

                          {/* ROLE */}
                          <td className="px-5 py-4">{group.role}</td>

                          {/* DATE RANGE + COUNT */}
                          <td className="whitespace-nowrap px-5 py-4 font-medium">
                            {group.firstDate === group.lastDate
                              ? formatDateKey(group.firstDate)
                              : `${formatDateKey(group.firstDate)} – ${formatDateKey(group.lastDate)}`}

                            <p className="mt-0.5 text-xs font-normal text-slate-500">
                              {group.items.length} timesheet{group.items.length === 1 ? "" : "s"}
                            </p>
                          </td>

                          {/* STATUS */}
                          <td className="px-5 py-4">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-800 ring-1 ring-inset ring-orange-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                              Escalated
                            </span>
                          </td>

                          {/* ACTION */}
                          <td className="px-5 py-4">
                            <motion.button
                              type="button"
                              whileHover={{ y: -1 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => openView(group.id, true)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#14506f] bg-white px-4 py-2 text-xs font-semibold text-[#0b2f45] shadow-sm hover:bg-sky-50"
                            >
                              <Eye size={14} />
                              View
                            </motion.button>
                          </td>
                        </motion.tr>
                      ))}
                    </AnimatePresence>
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ================= TIMESHEETS POPUP ================= */}
        <AnimatePresence>
          {viewGroup && (
            <motion.div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#071a28]/70 p-3 backdrop-blur-sm sm:p-6"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && !showRejectModal) setViewEmployeeId("");
              }}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 24, scale: 0.97 }}
                transition={{ type: "spring", stiffness: 340, damping: 30 }}
                className="flex max-h-[92vh] w-full max-w-[96vw] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
              >
                {/* POPUP HEADER */}
                <div className="relative flex items-start justify-between gap-4 bg-gradient-to-r from-[#0b2f45] to-[#14506f] p-5 text-white">
                  <div>
                    <h2 className="font-serif text-xl font-bold">
                      {viewGroup.employee?.name || "Unknown"}'s Timesheets
                    </h2>
                    <p className="mt-1 text-sm text-sky-100">
                      {viewGroup.employee?.empId || "—"} · {viewGroup.role} ·{" "}
                      {viewGroup.isEscalated ? "Escalated Timesheets" : dateRangeLabel}
                      {" "}· {viewGroup.items.length} pending
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewEmployeeId("")}
                    aria-label="Close"
                    className="rounded-lg p-2 text-white hover:bg-white/15"
                  >
                    <X size={20} />
                  </button>

                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-transparent via-amber-300 to-transparent" />
                </div>

                {/* POPUP TABLE */}
                <div className="overflow-auto">
                  <table className="w-full min-w-[2000px] text-left text-sm text-slate-800">
                    <thead className="sticky top-0 z-10 bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">
                      <tr>
                        {headings.map((h) => (
                          <th key={h} className="whitespace-nowrap px-4 py-4 font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200">
                      {viewGroup.items.map((item) => {
                        const employee =
                          typeof item.employeeId === "object" ? item.employeeId : {};
                        const role =
                          typeof employee?.roleId === "object"
                            ? employee.roleId?.roleName
                            : "—";
                        const project =
                          typeof item.projectId === "object"
                            ? item.projectId?.projectName
                            : "—";
                        const busy = actionId === item._id;

                        return (
                          <tr
                            key={item._id}
                            className={`${getApprovalRowClass(item)} align-top transition-colors`}
                          >
                            <td className="whitespace-nowrap px-4 py-4 shadow-[inset_4px_0_0_0_#f59e0b]">
                              <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#0b2f45] to-[#348aaf] text-white ring-2 ring-amber-300">
                                  <UserRound size={18} />
                                </div>
                                <div>
                                  <p className="font-semibold text-[#0b2f45]">
                                    {employee?.name || "Unknown"}
                                  </p>
                                  <p className="text-xs text-slate-600">
                                    {employee?.empId || "—"}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-4">{role || "—"}</td>
                            <td className="whitespace-nowrap px-4 py-4 font-medium">
                              {formatDateTime(item.date)}
                            </td>
                            <td className="px-4 py-4">{item.taskType}</td>
                            <td className="px-4 py-4">{project || "—"}</td>
                            <td className="px-4 py-4 font-semibold text-[#0b2f45]">
                              {item.task || "—"}
                            </td>
                            <td className="max-w-80 whitespace-normal px-4 py-4">
                              {item.description || "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-4">
                              {formatMinutes(item.estimatedTime)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-4">
                              {formatDateTime(item.startTime)}
                            </td>
                            <td className="min-w-[180px] px-4 py-4">
  {item.breakTime?.startTime ? (
    <div className="space-y-1 text-sm">
      <p>
        <span className="font-medium text-slate-600">Start:</span>{" "}
        {new Date(item.breakTime.startTime).toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
          timeZone: "Asia/Kolkata",
        })}
      </p>

      <p>
        <span className="font-medium text-slate-600">End:</span>{" "}
        {item.breakTime.endTime
          ? new Date(item.breakTime.endTime).toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
              timeZone: "Asia/Kolkata",
            })
          : "—"}
      </p>

      <p>
        <span className="font-medium text-amber-700">Duration:</span>{" "}
        <span className="font-medium text-amber-700">
          {item.breakTime.duration != null
            ? formatMinutes(item.breakTime.duration)
            : "—"}
        </span>
      </p>
    </div>
  ) : (
    "—"
  )}
</td>
                            <td className="whitespace-nowrap px-4 py-4">
                              {formatDateTime(item.endTime)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-4 font-medium">
                              {formatMinutes(item.totalCompletionTime)}
                            </td>
                            <td className="min-w-[250px] whitespace-normal px-4 py-4 text-slate-700">
                              {item.employeeResponseHistory?.length > 0
                                ? item.employeeResponseHistory[
                                    item.employeeResponseHistory.length - 1
                                  ]?.reason || "—"
                                : "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-4 font-bold text-sky-800">
                              {item.efficiency == null ? "—" : `${item.efficiency}%`}
                            </td>

                            <td className="px-4 py-4">
                              <div className="flex min-w-[120px] flex-col gap-2">
                                <motion.button
                                  type="button"
                                  whileHover={{ y: -1 }}
                                  whileTap={{ scale: 0.95 }}
                                  disabled={busy}
                                  onClick={(e) => handleApprove(item, e.currentTarget)}
                                  className="relative inline-flex items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-gradient-to-r from-emerald-700 to-emerald-500 px-3 py-2 text-xs font-semibold text-white shadow-[0_6px_16px_-6px_rgba(16,185,129,0.9)] disabled:opacity-60"
                                >
                                  <span className="ts-anim pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-white/40 blur-md [animation:tsShimmer_2.4s_ease-in-out_infinite]" />
                                  {busy ? (
                                    <RefreshCw size={13} className="relative animate-spin" />
                                  ) : (
                                    <CheckCircle2 size={14} className="relative" />
                                  )}
                                  <span className="relative">Approve</span>
                                </motion.button>

                                <motion.button
                                  type="button"
                                  whileHover={{ y: -1 }}
                                  whileTap={{ scale: 0.95 }}
                                  disabled={busy}
                                  onClick={() => openRejectModal(item)}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-100 px-3 py-2 text-xs font-semibold text-rose-800 ring-1 ring-inset ring-rose-300 hover:bg-rose-200 disabled:opacity-60"
                                >
                                  <XCircle size={14} />
                                  Reject
                                </motion.button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ================= REJECT MODAL ================= */}
        <AnimatePresence>
          {showRejectModal && (
            <motion.div
              className="fixed inset-0 z-[60] flex items-center justify-center bg-[#071a28]/70 p-4 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                initial={{ opacity: 0, y: 24, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 24, scale: 0.95 }}
                transition={{ type: "spring", stiffness: 340, damping: 28 }}
                className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
              >
                <div className="relative border-b border-slate-200 bg-gradient-to-r from-[#0b2f45] to-[#14506f] p-5 text-white">
                  <h2 className="font-serif text-xl font-bold">Reject Timesheet</h2>
                  <p className="mt-1 text-sm text-sky-100">
                    Employee: {selectedTimesheet?.employeeId?.name || "Unknown"}
                  </p>
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-transparent via-amber-300 to-transparent" />
                </div>

                <form onSubmit={handleReject}>
                  <div className="p-5">
                    <label className="mb-2 block text-sm font-semibold text-slate-800">
                      Rejection Reason <span className="text-rose-600">*</span>
                    </label>

                    <textarea
                      rows={4}
                      autoFocus
                      required
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Explain why this timesheet is being rejected..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm text-slate-800 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
                    />
                  </div>

                  <div className="flex justify-end gap-3 border-t border-slate-200 bg-slate-50 p-5">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      disabled={Boolean(actionId)}
                      onClick={closeRejectModal}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                    >
                      Cancel
                    </motion.button>

                    <motion.button
                      type="submit"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.95 }}
                      disabled={Boolean(actionId) || !rejectionReason.trim()}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-700 to-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md disabled:opacity-50"
                    >
                      {actionId ? (
                        <RefreshCw size={15} className="animate-spin" />
                      ) : (
                        <XCircle size={15} />
                      )}
                      Confirm Rejection
                    </motion.button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}