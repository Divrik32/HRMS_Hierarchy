import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import gsap from "gsap";
import {Clock3, Plus, RefreshCw, Search, Play, Square, Coffee, CheckCircle2, XCircle, Clock, Trash2, RotateCcw, Pencil, Check, X,} from "lucide-react";
import api from "../../api/axios";
import { toast } from "react-toastify";
import * as XLSX from "xlsx-js-style";
import { FileSpreadsheet, Eye, MessageSquare, Send } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";

import {
  addTimesheetDraft,
  updateTimesheetDraft,
  removeTimesheetDraft,
  removeSavedTimesheetDrafts,
  selectTimesheetDrafts,
  selectCompletedTimesheetDrafts,
  addInlineRowDraft,
  updateInlineRowDraft,
  removeInlineRowDraft,
  removeUnstartedInlineRows,
  selectInlineRows,
  selectInProgressTimesheetData,
} from "../../redux/slices/timesheetSlice";

/* =========================================================
   Helpers
   ========================================================= */
const blankInline = {
  taskType: "Project",
  projectId: "",
  task: "Development",
  description: "",
  estimatedTime: "",
  estimatedHours: "",
  estimatedMinutes: "",
  idleHours: "0",
  idleMinutes: "0",
};
const isBlankInlineRow = (row) => {
  const form = row?.form || {};

  return (
    (form.taskType || "Project") === "Project" &&
    !String(form.projectId || "").trim() &&
    (form.task || "Development") === "Development" &&
    !String(form.description || "").trim() &&
    Number(form.estimatedHours || 0) === 0 &&
    Number(form.estimatedMinutes || 0) === 0 &&
    Number(form.estimatedTime || 0) === 0 &&
    Number(form.idleHours || 0) === 0 &&
    Number(form.idleMinutes || 0) === 0
  );
};

const IST = "Asia/Kolkata";
const getTodayIST = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    timeZone: IST,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const formatTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-IN", {
    timeZone: IST,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};
const toISTDateTimeInput = (value) => {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type) => parts.find((p) => p.type === type)?.value || "";

  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
};

const fromISTDateTimeInput = (value) => {
  if (!value) return null;

  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/
  );

  if (!match) return null;

  const [, year, month, day, hour, minute] = match;

  // IST = UTC + 05:30
  return new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour) - 5,
      Number(minute) - 30
    )
  ).toISOString();
};

const formatMinutes = (value) => {
  if (value == null) return "—";

  const minutes = Number(value);

  if (!Number.isFinite(minutes)) return "—";

  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;

  if (hours > 0 && remaining > 0) {
    return `${hours} hr ${remaining} min`;
  }

  if (hours > 0) {
    return `${hours} hr`;
  }

  return `${remaining} min`;
};

const getBreakDurationMinutes = (breakTime, currentTime = Date.now()) => {
  if (!breakTime?.startTime) return null;

  const start = new Date(breakTime.startTime).getTime();

  const end = breakTime.endTime
    ? new Date(breakTime.endTime).getTime()
    : currentTime;

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return null;
  }

  return Math.max(0, Math.round((end - start) / 60000));
};

const getBreakDisplayDuration = (breakTime, currentTime) => {
  if (!breakTime?.startTime) return "—";
  const duration = breakTime.endTime && breakTime.duration != null ? Number(breakTime.duration) : getBreakDurationMinutes(breakTime, currentTime);
  return formatMinutes(duration);
};

const getBreakTimeRange = (breakTime) => {
  if (!breakTime?.startTime) return "";
  const start = formatTime(breakTime.startTime);
  if (!breakTime.endTime) return start;
  const end = formatTime(breakTime.endTime);
  return `${start} to ${end}`;
};

const getStatusClass = (status) => {
  if (status === "Approved") return "bg-emerald-100 text-emerald-800 ring-emerald-300";
  if (status === "Rejected") return "bg-rose-100 text-rose-800 ring-rose-300";
  return "bg-amber-100 text-amber-800 ring-amber-300";
};

const getTaskStatusClass = (status) => {
  if (status === "Completed") return "bg-emerald-100 text-emerald-800 ring-emerald-300";
  if (status === "In Progress") return "bg-sky-100 text-sky-800 ring-sky-300";
  if (status === "On Break") return "bg-orange-100 text-orange-800 ring-orange-300";
  return "bg-slate-100 text-slate-700 ring-slate-300";
};
const getProjectName = (projectId, projects = []) => {
  const id =
    typeof projectId === "object" && projectId !== null
      ? projectId._id || projectId.id
      : projectId;

  if (!id) return "—";

  const project = projects.find(
    (p) => String(p._id) === String(id)
  );

  return project?.projectName || project?.name || "—";
};

const getApprovalRowClass = (item) => {
  const status = item.approvalStatus || "Pending";
  const isUpdatedPending = Number(item.resubmissionCount || 0) > 0;

  if (status === "Approved") {
    return "bg-green-50 hover:bg-green-100";
  }

  if (status === "Rejected") {
    return "bg-red-50 hover:bg-red-100";
  }

  if (status === "Pending" && isUpdatedPending) {
    return "bg-purple-50 hover:bg-purple-100";
  }

  return "bg-yellow-50 hover:bg-yellow-100";
};

const getAccent = () => "";

/* Gold star burst fired from an element (used by the Save button) */
const burstGlitter = (el) => {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const colors = ["#fde68a", "#fbbf24", "#ffffff", "#fcd34d", "#34d399"];
  const star =
    "polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)";

  // expanding ring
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

  // stars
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
  "Date", "Task Type", "Project", "Task / Module", "Description", "Estimated",
  "Start", "Break", "End", "Working Time", "Efficiency",
  "Task Status"
];

const filters = ["All", "Pending", "Updated Pending", "Approved", "Rejected"];

const inputCls =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200";

/* =========================================================
   Page
   ========================================================= */
export default function Timesheet() {
  const reduce = useReducedMotion();
  const dispatch = useDispatch();
  const [employeeScopeKey, setEmployeeScopeKey] = useState(null);
  const autoInlineRowRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [replyOpenId, setReplyOpenId] = useState(null);
const [replyText, setReplyText] = useState("");
const [replySending, setReplySending] = useState(false);
const handleSendNotificationReply = async (notificationId) => {
  try {
    if (!replyText.trim()) {
      toast.error("Please enter your reply.");
      return;
    }

    setReplySending(true);

    await api.post(`/notifications/${notificationId}/reply`, {
      reply: replyText.trim(),
    });

    toast.success("Reply sent successfully.");

    setReplyText("");
    setReplyOpenId(null);

    await loadNotifications();
  } catch (error) {
    toast.error(
      error.response?.data?.message || "Failed to send reply."
    );
  } finally {
    setReplySending(false);
  }
};
useEffect(() => {
  const interval = setInterval(() => {
    setCurrentTime(Date.now());
  }, 1000);
  return () => clearInterval(interval);
}, []);
  // Prevent duplicate backup API calls
const backedUpDraftsRef = useRef(new Set());
  const timesheetDrafts = useSelector((state) =>
    employeeScopeKey
      ? selectTimesheetDrafts(state, employeeScopeKey)
      : []
  );
  const completedDrafts = useSelector((state) =>
    employeeScopeKey
      ? selectCompletedTimesheetDrafts(state, employeeScopeKey)
      : []
  );
  const [timesheets, setTimesheets] = useState([]);
const [notifications, setNotifications] = useState([]);
const [notificationLoading, setNotificationLoading] = useState(false);
const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
// Hidden notifications: X অথবা 30-second auto-hide
const [hiddenNotificationIds, setHiddenNotificationIds] = useState(
  () => new Set()
);

// Each notification gets its own independent timer
const notificationTimersRef = useRef(new Map());
// Currently visible notification
const [activeNotificationId, setActiveNotificationId] = useState(null);

// Notifications dismissed using X (not acknowledged)
const [dismissedNotificationIds, setDismissedNotificationIds] = useState(
  () => new Set()
);

// Keep notification IDs stable across polling updates
const notificationIdsKey = notifications
  .map((notification) => String(notification._id))
  .join("|");
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState("");
  const [error, setError] = useState("");
  const [hideAutoInlineRow, setHideAutoInlineRow] = useState(false);
  const inlineRows = useSelector((state) =>
  employeeScopeKey
    ? selectInlineRows(state, employeeScopeKey)
    : []
);
  const [savingRowId, setSavingRowId] = useState("");

  const [dateFrom, setDateFrom] = useState(getTodayIST);
  const [dateTo, setDateTo] = useState(getTodayIST);
  const [rejectedDateFrom, setRejectedDateFrom] = useState(getTodayIST);
  const [rejectedDateTo, setRejectedDateTo] = useState(getTodayIST);
  // one inline editor at a time: { id, field, value }
  const [editing, setEditing] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [rejectedEditingId, setRejectedEditingId] = useState("");
  const [rejectedDrafts, setRejectedDrafts] = useState({});
  const [rejectionComments, setRejectionComments] = useState({});
  const [rejectionSubmittingId, setRejectionSubmittingId] = useState("");
  const [showRecordsModal, setShowRecordsModal] = useState(false);
  const [recordsDateFrom, setRecordsDateFrom] = useState("");
  const [recordsDateTo, setRecordsDateTo] = useState("");

const loadData = useCallback(async () => {
  setLoading(true);
  setError("");

  try {
    const [profileResponse, timesheetRes, projectRes] = await Promise.all([
      api.get("/employees/profile/me"),
      api.get("/timesheets"),
      api.get("/projects/timesheet-projects"),
    ]);

    const currentEmployee = profileResponse.data?.employee;

    if (!currentEmployee?._id) {
      throw new Error("Employee profile not found");
    }

    const companyId =
      currentEmployee.companyId?._id ||
      currentEmployee.companyId;

    if (!companyId) {
      throw new Error("Employee company not found");
    }

    const scopeKey = `${companyId}:${currentEmployee._id}`;

    setEmployeeScopeKey(scopeKey);
    setTimesheets(timesheetRes.data?.timesheets || []);
    autoInlineRowRef.current = null;
    setHideAutoInlineRow(false);
    setProjects(projectRes.data?.projects || []);
  } catch (err) {
    setError(
      err.response?.data?.message ||
        err.message ||
        "Failed to load timesheet data."
    );
  } finally {
    setLoading(false);
  }
}, []);
const refreshTimesheets = useCallback(async () => {
  try {
    const response = await api.get("/timesheets");
    setTimesheets(response.data?.timesheets || []);
  } catch (error) {
    toast.error(
      error.response?.data?.message ||
        "Failed to refresh timesheets."
    );
  }
}, []);

  useEffect(() => {
    loadData();
  }, [loadData]);
/* =========================================
   TASK DUE DATE NOTIFICATIONS
   Fetch immediately and poll every 30 seconds
========================================= */


/* =========================================
   TASK DUE DATE NOTIFICATIONS
   Fetch immediately and poll every 30 seconds
========================================= */

const loadNotifications = useCallback(async () => {
  try {
    setNotificationLoading(true);

    const response = await api.get("/notifications");

    const fetchedNotifications =
      response.data?.notifications || [];

    setNotifications(fetchedNotifications);

    setUnreadNotificationCount(
      response.data?.unreadCount || 0
    );
  } catch (error) {
    console.error(
      "Notification fetch error:",
      error.response?.data || error.message
    );
  } finally {
    setNotificationLoading(false);
  }
}, []);

useEffect(() => {
  loadNotifications();

  const interval = setInterval(() => {
    loadNotifications();
  }, 3000);

  return () => clearInterval(interval);
}, [loadNotifications]);

/* =========================================
   INDIVIDUAL 30-SECOND AUTO-HIDE
   Every notification has its own timer
========================================= */

useEffect(() => {
  const currentIds = new Set(
    notifications.map((notification) =>
      String(notification._id)
    )
  );

  // Clear timers for notifications no longer in API response
  notificationTimersRef.current.forEach((timer, id) => {
    if (!currentIds.has(id)) {
      clearTimeout(timer);
      notificationTimersRef.current.delete(id);
    }
  });

  // Start a timer only for newly received notifications
  notifications.forEach((notification) => {
    const id = String(notification._id);

    if (
      hiddenNotificationIds.has(id) ||
      notificationTimersRef.current.has(id)
    ) {
      return;
    }

    const timer = setTimeout(() => {
      notificationTimersRef.current.delete(id);

      setHiddenNotificationIds((prev) => {
        const updated = new Set(prev);
        updated.add(id);
        return updated;
      });
    }, 60000);

    notificationTimersRef.current.set(id, timer);
  });
}, [notifications, hiddenNotificationIds]);

// Clear all timers when the component unmounts
useEffect(() => {
  return () => {
    notificationTimersRef.current.forEach((timer) => {
      clearTimeout(timer);
    });

    notificationTimersRef.current.clear();
  };
}, []);

/* =========================================
   DISMISS NOTIFICATION (X)
   Does NOT acknowledge
========================================= */

const handleDismissNotification = (notificationId) => {
  const id = String(notificationId);

  const timer = notificationTimersRef.current.get(id);

  if (timer) {
    clearTimeout(timer);
    notificationTimersRef.current.delete(id);
  }

  setHiddenNotificationIds((prev) => {
    const updated = new Set(prev);
    updated.add(id);
    return updated;
  });
};

/* =========================================
   ACKNOWLEDGE NOTIFICATION
========================================= */
/* =========================================
   ACKNOWLEDGE NOTIFICATION
========================================= */
const handleAcknowledgeNotification = async (notificationId) => {
  try {
    const id = String(notificationId);

    const notification = notifications.find(
      (item) => String(item._id) === id
    );

    await api.patch(
      `/notifications/${notificationId}/acknowledge`
    );

    // Get actual Task Allocation ID
    const taskId =
      notification?.taskAllocationId?._id ||
      notification?.taskAllocationId;

    if (taskId) {
      const storageKey = "tm_real_reminders_v1";

      let reminderData = {};

      try {
        reminderData =
          JSON.parse(localStorage.getItem(storageKey)) || {};
      } catch {
        reminderData = {};
      }

      // Update the corresponding task reminder
      reminderData[String(taskId)] = {
        ...reminderData[String(taskId)],
        acknowledged: true,
        snoozeUntil: 0,
      };

      localStorage.setItem(
        storageKey,
        JSON.stringify(reminderData)
      );

      // Notify TaskManager immediately
      window.dispatchEvent(
        new CustomEvent("task-reminder-state-updated")
      );
    }

    const timer = notificationTimersRef.current.get(id);

    if (timer) {
      clearTimeout(timer);
      notificationTimersRef.current.delete(id);
    }

    setNotifications((prev) =>
      prev.filter(
        (item) => String(item._id) !== id
      )
    );

    setUnreadNotificationCount((prev) =>
      Math.max(0, prev - 1)
    );

    toast.success("Notification acknowledged.");

  } catch (error) {
    toast.error(
      error.response?.data?.message ||
        "Failed to acknowledge notification."
    );
  }
};

  // =============================================
// REMOVE INLINE ROWS WITHOUT START TIME
// ON PAGE REFRESH
// =============================================

useEffect(() => {
  if (!employeeScopeKey) return;

  dispatch(
    removeUnstartedInlineRows({
      scopeKey: employeeScopeKey,
    })
  );
}, [dispatch, employeeScopeKey]);
  // =============================================
// AUTO BACKUP ALL COMPLETED REDUX DRAFTS
// =============================================

useEffect(() => {
  if (!employeeScopeKey || completedDrafts.length === 0) {
    return;
  }

  const backupCompletedDrafts = async () => {
    for (const draft of completedDrafts) {
      const clientTimesheetId = draft.clientTimesheetId;

      if (!clientTimesheetId) continue;

      // Already backed up or request in progress
      if (backedUpDraftsRef.current.has(clientTimesheetId)) {
        continue;
      }

      // Mark as processing
      backedUpDraftsRef.current.add(clientTimesheetId);

      try {
        await api.post(
          "/timesheets/save-completed-draft",
          {
            draft,
          }
        );

        console.log(
          "Completed draft backed up:",
          clientTimesheetId
        );

      } catch (error) {
        // Allow retry if backup fails
        backedUpDraftsRef.current.delete(clientTimesheetId);

        console.error(
          "Completed draft backup failed:",
          clientTimesheetId,
          error.response?.data || error.message
        );
      }
    }
  };

  backupCompletedDrafts();

}, [employeeScopeKey, completedDrafts]);

  /* ---------- create ---------- */
  /* ---------- Inline Rows ---------- */


const createInlineRow = () => ({
  id:
    globalThis.crypto?.randomUUID?.() ||
    `inline-${Date.now()}-${Math.random()}`,

  form: { ...blankInline },

  date: new Date().toISOString(),

  dateTime: new Date().toLocaleString("en-IN", {
    timeZone: IST,
  }),
});

const addInlineRow = () => {
  if (!employeeScopeKey) {
    toast.error("Employee information not loaded.");
    return;
  }

  // Check whether a blank row already exists.
  const hasBlankRow =
    inlineRows.some(isBlankInlineRow) ||
    (!hideAutoInlineRow && !inlineRows.some(isBlankInlineRow));

  if (hasBlankRow) {
    toast.info("A blank row is already available.");
    return;
  }

  dispatch(
    addInlineRowDraft({
      scopeKey: employeeScopeKey,
      row: createInlineRow(),
    })
  );
};

const updateInlineRow = (rowId, key, value) => {
  if (!employeeScopeKey) return;

  // Auto-generated row
  if (rowId === "auto-inline-row") {
    // First character: create a new row only once
    if (!autoInlineRowRef.current) {
      const newRow = {
        id:
          globalThis.crypto?.randomUUID?.() ||
          `inline-${Date.now()}-${Math.random()}`,
        form: {
          ...blankInline,
          [key]: value,
        },
        date: new Date().toISOString(),
        dateTime: new Date().toLocaleString("en-IN", {
          timeZone: IST,
        }),
      };

      autoInlineRowRef.current = newRow;

      dispatch(
        addInlineRowDraft({
          scopeKey: employeeScopeKey,
          row: newRow,
        })
      );

      setHideAutoInlineRow(true);
      return;
    }

    // Subsequent characters: update the same row
    const existingRow = autoInlineRowRef.current;

    const updatedForm = {
      ...existingRow.form,
      [key]: value,
    };

    autoInlineRowRef.current = {
      ...existingRow,
      form: updatedForm,
    };

    dispatch(
      updateInlineRowDraft({
        scopeKey: employeeScopeKey,
        rowId: existingRow.id,
        updates: {
          form: updatedForm,
        },
      })
    );

    return;
  }

  // Existing Redux row
  const existingRow = inlineRows.find((row) => row.id === rowId);

  if (!existingRow) return;

  dispatch(
    updateInlineRowDraft({
      scopeKey: employeeScopeKey,
      rowId,
      updates: {
        form: {
          ...existingRow.form,
          [key]: value,
        },
      },
    })
  );
};

const updateInlineEstimatedTime = (rowId, key, value, row) => {
  if (!employeeScopeKey) return;

  const hours = Number(
    key === "estimatedHours"
      ? value || 0
      : row.form.estimatedHours || 0
  );

  const minutes = Number(
    key === "estimatedMinutes"
      ? value || 0
      : row.form.estimatedMinutes || 0
  );

  // Hour select না করলেও default 0
  const estimatedTime = String(hours * 60 + minutes);

  const updatedForm = {
    ...row.form,
    estimatedHours: String(hours),
    estimatedMinutes:
      key === "estimatedMinutes"
        ? value
        : row.form.estimatedMinutes || "",
    [key]: value,
    estimatedTime,
  };

  if (rowId === "auto-inline-row") {
    const newRow = {
      id:
        globalThis.crypto?.randomUUID?.() ||
        `inline-${Date.now()}-${Math.random()}`,
      form: updatedForm,
      date: new Date().toISOString(),
      dateTime: new Date().toLocaleString("en-IN", {
        timeZone: IST,
      }),
    };

    dispatch(
      addInlineRowDraft({
        scopeKey: employeeScopeKey,
        row: newRow,
      })
    );

    setHideAutoInlineRow(true);
    return;
  }

  dispatch(
    updateInlineRowDraft({
      scopeKey: employeeScopeKey,
      rowId,
      updates: {
        form: updatedForm,
      },
    })
  );
};

const updateInlineIdleTime = (rowId, key, value, row) => {
  if (!employeeScopeKey) return;

  const updatedForm = {
    ...row.form,
    [key]: value,
  };

  if (rowId === "auto-inline-row") {
    const newRow = {
      id:
        globalThis.crypto?.randomUUID?.() ||
        `inline-${Date.now()}-${Math.random()}`,
      form: updatedForm,
      date: new Date().toISOString(),
      dateTime: new Date().toLocaleString("en-IN", {
        timeZone: IST,
      }),
    };

    dispatch(
      addInlineRowDraft({
        scopeKey: employeeScopeKey,
        row: newRow,
      })
    );

    setHideAutoInlineRow(true);
    return;
  }

  dispatch(
    updateInlineRowDraft({
      scopeKey: employeeScopeKey,
      rowId,
      updates: {
        form: updatedForm,
      },
    })
  );
};

const removeInlineRow = (rowId) => {
  if (rowId === "auto-inline-row") {
    setHideAutoInlineRow(false);
    return;
  }

  if (!employeeScopeKey) return;

  dispatch(
    removeInlineRowDraft({
      scopeKey: employeeScopeKey,
      rowId,
    })
  );

  // Keep one blank row available.
  setHideAutoInlineRow(false);
};

const inProgressTasks = useSelector((state) =>
  selectInProgressTimesheetData(state, employeeScopeKey)
);

const hasAnotherRunningTask = (currentId) => {
  const currentKey = currentId ? String(currentId) : "";

  const allTasks = [
    ...(timesheets || []),
    ...(timesheetDrafts || []),
    ...(inlineRows || []),
    ...(inProgressTasks || []),
  ];

  return allTasks.some((task) => {
    if (
      !task ||
      !["In Progress", "On Break"].includes(task.taskStatus)
    ) {
      return false;
    }

    const taskIds = [
      task.clientTimesheetId,
      task._id,
      task.id,
    ]
      .filter(Boolean)
      .map(String);

    // Current task-টি বাদ দিয়ে অন্য active task খুঁজবে
    const isCurrentTask = currentKey && taskIds.includes(currentKey);

    return !isCurrentTask;
  });
};

const handleInlineSave = (form, rowId, row) => {
  if (!employeeScopeKey) {
    toast.error("Employee information not loaded.");
    return;
  }

  if (!form?.taskType) {
    toast.error("Please select task type.");
    return;
  }

  if (!form?.projectId) {
    toast.error("Please select project.");
    return;
  }

  if (!form?.task) {
    toast.error("Please select task.");
    return;
  }

  if (!form?.description?.trim()) {
    toast.error("Please enter description.");
    return;
  }

  const estimatedTime =
    Number(form.estimatedTime) ||
    Number(form.estimatedHours || 0) * 60 +
      Number(form.estimatedMinutes || 0);

  if (!estimatedTime || estimatedTime <= 0) {
    toast.error("Please enter estimated time.");
    return;
  }

  const idleTime =
    Number(form.idleHours || 0) * 60 +
    Number(form.idleMinutes || 0);

  const [companyId, employeeId] = employeeScopeKey.split(":");

  const selectedProject = projects.find(
    (project) => project._id === form.projectId
  );

  // Keep the same ID for retries and duplicate protection.
  const clientTimesheetId =
    row?.clientTimesheetId ||
    (row?.id && row.id !== "auto-inline-row"
      ? row.id
      : globalThis.crypto?.randomUUID?.() ||
        `draft-${Date.now()}-${Math.random()}`);

  const draft = {
    clientTimesheetId,
    companyId,
    employeeId,

    taskType: form.taskType,
    projectId: form.projectId,
    projectName:
      selectedProject?.projectName ||
      selectedProject?.name ||
      "",

    task: form.task,
    description: form.description.trim(),

    date: row?.date || new Date().toISOString(),

    estimatedTime,
    idleTime,

    startTime: row?.startTime || null,
    endTime: row?.endTime || null,
    breakTime: row?.breakTime || null,

    totalCompletionTime:
      row?.totalCompletionTime ?? null,

    efficiency: row?.efficiency ?? null,
    estimatedError: row?.estimatedError ?? null,

    taskStatus: row?.taskStatus || "Not Started",
    approvalStatus: "Pending",
  };

  // Save into Redux Draft Stack.
  dispatch(
    addTimesheetDraft({
      scopeKey: employeeScopeKey,
      draft,
    })
  );

  // Remove the original Inline Row.
  if (rowId && rowId !== "auto-inline-row") {
    dispatch(
      removeInlineRowDraft({
        scopeKey: employeeScopeKey,
        rowId,
      })
    );
  }

  toast.success(
    draft.taskStatus === "Completed"
      ? "Completed timesheet saved locally."
      : "Timesheet draft saved locally."
  );
};

const handleInlineTaskAction = (row, action) => {
  if (!employeeScopeKey) return;

  let targetRow = row;

  // Auto row-তে Action click করলে Redux Inline Row বানাবে
  if (row.id === "auto-inline-row") {
    targetRow = createInlineRow();

    dispatch(
      addInlineRowDraft({
        scopeKey: employeeScopeKey,
        row: targetRow,
      })
    );

    setHideAutoInlineRow(true);
  }

  const now = new Date().toISOString();
  const updates = {};

  if (action === "start") {
    const form = targetRow.form || {};

    // Hour select না করলে default 0 ধরা হবে
    const estimatedHours = Number(form.estimatedHours || 0);
    const estimatedMinutes = Number(form.estimatedMinutes || 0);

    const totalEstimatedMinutes =
      estimatedHours * 60 + estimatedMinutes;

    if (
      !form.taskType ||
      !form.projectId ||
      !form.task?.trim() ||
      !form.description?.trim()
    ) {
      toast.error(
        "Please fill Task Type, Project, Task / Module and Description before starting."
      );
      return;
    }

    // Estimated Time validation
    if (totalEstimatedMinutes <= 0) {
      toast.error("Please enter estimated time.");
      return;
    }

    if (
      targetRow.taskStatus &&
      targetRow.taskStatus !== "Not Started"
    ) {
      toast.error("This task cannot be started.");
      return;
    }

    if (targetRow.startTime) {
      toast.error("Task has already started.");
      return;
    }

if (hasAnotherRunningTask(targetRow.id)) {
  toast.error(
    "Another task is already running or on break. Complete it before starting a new task."
  );
  return;
}

    updates.startTime = now;
    updates.taskStatus = "In Progress";
  }

  if (action === "break") {
    if (
      targetRow.taskStatus !== "In Progress" ||
      !targetRow.startTime
    ) {
      toast.error("Start the task before taking a break.");
      return;
    }

    if (targetRow.breakTime?.startTime) {
      toast.error("Break has already been used.");
      return;
    }

    updates.breakTime = {
      startTime: now,
      endTime: null,
      duration: null,
    };

    updates.taskStatus = "On Break";
  }

  if (action === "resume") {
    if (
      targetRow.taskStatus !== "On Break" ||
      !targetRow.breakTime?.startTime ||
      targetRow.breakTime?.endTime
    ) {
      toast.error("No active break found.");
      return;
    }

    const breakStart = new Date(targetRow.breakTime.startTime);
    const breakEnd = new Date(now);

    updates.breakTime = {
      ...targetRow.breakTime,
      endTime: now,
      duration: Math.max(
        0,
        Math.round((breakEnd - breakStart) / 60000)
      ),
    };

    updates.taskStatus = "In Progress";
  }

  if (action === "end") {
    if (
      targetRow.taskStatus !== "In Progress" ||
      !targetRow.startTime ||
      targetRow.endTime
    ) {
      toast.error("Task cannot be ended.");
      return;
    }

    if (
      targetRow.breakTime?.startTime &&
      !targetRow.breakTime?.endTime
    ) {
      toast.error("Please resume your task before ending it.");
      return;
    }

    const start = new Date(targetRow.startTime);
    const end = new Date(now);

    const elapsedMinutes = Math.max(
      0,
      Math.round((end - start) / 60000)
    );

    const breakMinutes = Number(
      targetRow.breakTime?.duration || 0
    );

    const totalCompletionTime = Math.max(
      0,
      elapsedMinutes - breakMinutes
    );

    const estimatedTime =
      Number(targetRow.form?.estimatedHours || 0) * 60 +
      Number(targetRow.form?.estimatedMinutes || 0);

    const efficiency =
      totalCompletionTime > 0
        ? Number(
            (
              (estimatedTime / totalCompletionTime) *
              100
            ).toFixed(2)
          )
        : 0;

    updates.endTime = now;
    updates.totalCompletionTime = totalCompletionTime;
    updates.estimatedError = totalCompletionTime - estimatedTime;
    updates.efficiency = efficiency;
    updates.taskStatus = "Completed";
  }

  // Inline row update
  dispatch(
    updateInlineRowDraft({
      scopeKey: employeeScopeKey,
      rowId: targetRow.id,
      updates,
    })
  );

  // End করার সঙ্গে সঙ্গেই completed row-টি
  // Timesheet Draft Stack-এ পাঠাবে।
  if (action === "end") {
    const completedRow = {
      ...targetRow,
      ...updates,
    };

    handleInlineSave(
      completedRow.form,
      completedRow.id,
      completedRow
    );

    return;
  }

  toast.success(
    action === "start"
      ? "Task started successfully."
      : action === "break"
      ? "Break started."
      : "Task resumed."
  );
};

const handleTaskAction = async (item, action) => {
  const isDraft = Boolean(item.clientTimesheetId);

  const actionKey = `${item._id || item.clientTimesheetId}-${action}`;

  setActionId(actionKey);

  try {
    // =========================================
    // REDUX DRAFT: NO API CALL
    // =========================================
    if (isDraft) {
      const now = new Date().toISOString();
      const updates = {};

      if (action === "start") {
        if (item.taskStatus !== "Not Started") {
          throw new Error("This task cannot be started.");
        }

        if (item.startTime) {
          throw new Error("Task has already started.");
        }

        if (hasAnotherRunningTask(item.clientTimesheetId)) {
          throw new Error(
            "Another task is already in progress. Complete it before starting a new task."
          );
        }

        updates.startTime = now;
        updates.taskStatus = "In Progress";
      }

      if (action === "break") {
        if (item.taskStatus !== "In Progress") {
          throw new Error("Task must be running before taking a break.");
        }

        if (item.breakTime?.startTime) {
          throw new Error("Break has already been used.");
        }

        updates.breakTime = {
          startTime: now,
          endTime: null,
          duration: null,
        };

        updates.taskStatus = "On Break";
      }

      if (action === "resume") {
        if (
          item.taskStatus !== "On Break" ||
          !item.breakTime?.startTime ||
          item.breakTime?.endTime
        ) {
          throw new Error("No active break found.");
        }

        const breakStart = new Date(item.breakTime.startTime);
        const breakEnd = new Date(now);

        updates.breakTime = {
          ...item.breakTime,
          endTime: now,
          duration: Math.max(
            0,
            Math.round((breakEnd - breakStart) / 60000)
          ),
        };

        updates.taskStatus = "In Progress";
      }

      if (action === "end") {
        if (
          item.taskStatus !== "In Progress" ||
          !item.startTime ||
          item.endTime
        ) {
          throw new Error("Task cannot be ended.");
        }

        if (item.breakTime?.startTime && !item.breakTime?.endTime) {
          throw new Error("Please resume your task before ending it.");
        }

        const start = new Date(item.startTime);
        const end = new Date(now);

        const totalCompletionTime = Math.max(
          0,
          Math.round((end - start) / 60000)
        );

        const estimatedTime = Number(item.estimatedTime || 0);

        const efficiency =
          totalCompletionTime > 0
            ? Number(
                (
                  (estimatedTime / totalCompletionTime) *
                  100
                ).toFixed(2)
              )
            : 0;

        updates.endTime = now;
        updates.totalCompletionTime = totalCompletionTime;
        updates.estimatedError = totalCompletionTime - estimatedTime;
        updates.efficiency = efficiency;
        updates.taskStatus = "Completed";
      }

      dispatch(
        updateTimesheetDraft({
          scopeKey: employeeScopeKey,
          clientTimesheetId: item.clientTimesheetId,
          updates,
        })
      );

      toast.success(
        action === "start"
          ? "Task started successfully."
          : action === "break"
          ? "Break started."
          : action === "resume"
          ? "Task resumed."
          : "Task completed successfully."
      );

      return;
    }

    // =========================================
    // SAVED MONGODB TIMESHEET
    // NO FULL PAGE RELOAD / NO LOADING SCREEN
    // =========================================
    const endpoints = {
      start: `/timesheets/${item._id}/start`,
      end: `/timesheets/${item._id}/end`,
      break: `/timesheets/${item._id}/break/start`,
      resume: `/timesheets/${item._id}/break/resume`,
    };

    if (!item._id || !endpoints[action]) {
      throw new Error("Invalid timesheet ID or action.");
    }

    if (
  action === "start" &&
  hasAnotherRunningTask(item._id)
) {
  throw new Error(
    "Another task is already running or on break. Complete it before starting a new task."
  );
}

    // Existing backend action remains unchanged
    await api.patch(endpoints[action]);

    // Fetch updated records in background
    const response = await api.get("/timesheets");
    const updatedTimesheets = response.data?.timesheets || [];

    // Update only timesheets state.
    // Do not call loadData(), so loading screen won't appear.
    setTimesheets(updatedTimesheets);

    toast.success("Timesheet updated successfully.");

  } catch (error) {
    console.error("Timesheet action error:", error);

    toast.error(
      error.response?.data?.message ||
        error.message ||
        "Unable to update timesheet."
    );
  } finally {
    setActionId(null);
  }
};

const handleDeleteTimesheet = async (item) => {
  const isDraft = Boolean(item.clientTimesheetId) && !item._id

  const confirmed = window.confirm(
    "Are you sure you want to delete this timesheet?"
  );

  if (!confirmed) return;

  const deleteKey = item._id || item.clientTimesheetId;

  setActionId(`delete-${deleteKey}`);

  try {
    if (isDraft) {
      // Redux Draft Delete
      dispatch(
        removeTimesheetDraft({
          scopeKey: employeeScopeKey,
          clientTimesheetId: item.clientTimesheetId,
        })
      );
    } else {
      // MongoDB Saved Timesheet Delete
      await api.delete(`/timesheets/${item._id}`);

      setTimesheets((prev) =>
        prev.filter((record) => record._id !== item._id)
      );
    }

    toast.success("Timesheet deleted successfully.");
  } catch (error) {
    toast.error(
      error.response?.data?.message ||
      "Failed to delete timesheet."
    );
  } finally {
    setActionId("");
  }
};

  /* ---------- edit estimated / idle ---------- */
const startEdit = (item, field) => {
  const totalMinutes = Number(
    field === "estimatedTime"
      ? item.estimatedTime ?? 0
      : item.idleTime ?? 0
  );

  setEditing({
    id: item._id,
    field,
    hours: String(Math.floor(totalMinutes / 60)),
    minutes: String(totalMinutes % 60),
  });
};

const saveEdit = async (item) => {
  const { field, hours, minutes } = editing;
  const isEstimated = field === "estimatedTime";
  if (
    hours === "" ||
    minutes === "" ||
    !Number.isInteger(Number(hours)) ||
    Number(hours) < 0 ||
    Number(hours) > 12 ||
    !Number.isInteger(Number(minutes)) ||
    Number(minutes) < 0 ||
    Number(minutes) > 59
  ) {
    toast.error(`Please select valid ${isEstimated ? "Estimated" : "Idle"} Time.`);
    return;
  }

  const totalMinutes =
    Number(hours) * 60 + Number(minutes);

  if (isEstimated && totalMinutes <= 0) {
    toast.error("Estimated time must be greater than zero.");
    return;
  }

  setSavingEdit(true);

  try {
    await api.patch(`/timesheets/${item._id}/edit`, {
      field,
      value: totalMinutes,
    });

    toast.success(
      isEstimated
        ? "Estimated time updated successfully."
        : "Idle time updated successfully."
    );

    setEditing(null);
    await refreshTimesheets();
  } catch (err) {
    toast.error(
      err.response?.data?.message ||
        (isEstimated
          ? "Failed to update estimated time."
          : "Failed to update idle time.")
    );
  } finally {
    setSavingEdit(false);
  }
};

  /* ---------- Rejected Timesheet Actions ---------- */
const startRejectedUpdate = (item) => {
  const totalMinutes = Number(item.estimatedTime) || 0;

  setRejectedDrafts((prev) => ({
    ...prev,
    [item._id]: {
      taskType: item.taskType || "Project",
      task: item.task || "Development",
      description: item.description || "",

      estimatedHours: String(Math.floor(totalMinutes / 60)),
      estimatedMinutes: String(totalMinutes % 60),

      startTime: toISTDateTimeInput(item.startTime),
      endTime: toISTDateTimeInput(item.endTime),
    },
  }));

  setRejectedEditingId(item._id);
};

const handleRejectedAccept = async (item) => {
  const totalMinutes = Number(item.estimatedTime || 0);

  const draft = rejectedDrafts[item._id] || {
    taskType: item.taskType || "Project",
    task: item.task || "Development",
    description: item.description || "",
    estimatedHours: String(Math.floor(totalMinutes / 60)),
    estimatedMinutes: String(totalMinutes % 60),
    startTime: toISTDateTimeInput(item.startTime),
    endTime: toISTDateTimeInput(item.endTime),
  };

  if (!["Project", "Learning", "Training"].includes(draft.taskType)) {
    toast.error("Please select a valid Task Type.");
    return;
  }

  if (
    ![
      "Testing",
      "Development",
      "Learning",
      "Graphics",
      "Management",
      "Meeting",
    ].includes(draft.task)
  ) {
    toast.error("Please select a valid Task / Module.");
    return;
  }

  if (!draft.description?.trim()) {
    toast.error("Please enter Description.");
    return;
  }

  if (
    draft.estimatedHours === "" ||
    draft.estimatedMinutes === "" ||
    !Number.isInteger(Number(draft.estimatedHours)) ||
    Number(draft.estimatedHours) < 0 ||
    Number(draft.estimatedHours) > 12 ||
    !Number.isInteger(Number(draft.estimatedMinutes)) ||
    Number(draft.estimatedMinutes) < 0 ||
    Number(draft.estimatedMinutes) > 59
  ) {
    toast.error("Please select valid Estimated Time.");
    return;
  }

  const estimatedTime =
    Number(draft.estimatedHours) * 60 +
    Number(draft.estimatedMinutes);

  if (estimatedTime <= 0) {
    toast.error("Estimated time must be greater than zero.");
    return;
  }

  // Start / End Time validation
  if (!draft.startTime || !draft.endTime) {
    toast.error("Please select both Start Time and End Time.");
    return;
  }

  const parsedStartTime = fromISTDateTimeInput(draft.startTime);
  const parsedEndTime = fromISTDateTimeInput(draft.endTime);

  if (!parsedStartTime || !parsedEndTime) {
    toast.error("Please select valid Start Time and End Time.");
    return;
  }

  if (new Date(parsedEndTime) <= new Date(parsedStartTime)) {
    toast.error("End Time must be after Start Time.");
    return;
  }

  const hasChanges =
    draft.taskType !== (item.taskType || "Project") ||
    draft.task !== (item.task || "Development") ||
    draft.description.trim() !== (item.description || "") ||
    estimatedTime !== Number(item.estimatedTime || 0) ||
    parsedStartTime !== (item.startTime
      ? new Date(item.startTime).toISOString()
      : null) ||
    parsedEndTime !== (item.endTime
      ? new Date(item.endTime).toISOString()
      : null);

  if (!hasChanges) {
    toast.error("Please change at least one field before accepting.");
    return;
  }

  setRejectionSubmittingId(item._id);

  try {
    await api.patch(
      `/timesheets/${item._id}/respond-to-rejection`,
      {
        response: "Accepted",
        taskType: draft.taskType,
        task: draft.task,
        description: draft.description.trim(),
        estimatedTime,

        startTime: parsedStartTime,
        endTime: parsedEndTime,
      }
    );

    toast.success(
      "Timesheet updated and resubmitted successfully."
    );

    setRejectedEditingId("");

    setRejectedDrafts((prev) => {
      const updated = { ...prev };
      delete updated[item._id];
      return updated;
    });

    await loadData();
  } catch (err) {
    toast.error(
      err.response?.data?.message ||
        "Failed to update and resubmit timesheet."
    );
  } finally {
    setRejectionSubmittingId("");
  }
};

  const handleRejectedComment = async (item) => {
    const reason = (rejectionComments[item._id] || "").trim();

    if (!reason) {
      toast.error("Please enter your comment.");
      return;
    }

    setRejectionSubmittingId(item._id);

    try {
      await api.patch(
        `/timesheets/${item._id}/respond-to-rejection`,
        {
          response: "Disagreed",
          reason,
        }
      );

      toast.success("Your comment has been submitted successfully.");

      setRejectionComments((prev) => ({
        ...prev,
        [item._id]: "",
      }));

      await loadData();
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          "Failed to submit your comment."
      );
    } finally {
      setRejectionSubmittingId("");
    }
  };

  const latestTimesheet = useMemo(() => {
  if (!timesheets.length) return null;

  return [...timesheets].sort(
    (a, b) => new Date(b.date) - new Date(a.date)
  )[0];
}, [timesheets]);

const displayedInlineRows = useMemo(() => {
  const rows = [...inlineRows];

  const hasBlankRow = rows.some(isBlankInlineRow);

  // Show one virtual blank row if no blank row exists
  // and the auto row has not been hidden by editing.
  if (!hasBlankRow && !hideAutoInlineRow) {
    rows.push({
      id: "auto-inline-row",
      form: { ...blankInline },
      dateTime: new Date().toLocaleString("en-IN", {
        timeZone: IST,
      }),
    });
  }

  return rows;
}, [inlineRows, hideAutoInlineRow]);

  /* ---------- derived ---------- */
const filteredTimesheets = useMemo(() => {
  return timesheets
    .filter((item) => {
      if (!dateFrom && !dateTo) return true;

      if (!item.date) return false;

      const itemDate = new Date(item.date);

      if (Number.isNaN(itemDate.getTime())) return false;

      const recordDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: IST,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(itemDate);

      if (dateFrom && recordDate < dateFrom) return false;
      if (dateTo && recordDate > dateTo) return false;

      return true;
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}, [timesheets, dateFrom, dateTo]);

const rejectedTimesheets = useMemo(() => {
  return timesheets
    .filter((item) => {
      if (item.approvalStatus !== "Rejected") return false;
      if (!rejectedDateFrom && !rejectedDateTo) return true;
      if (!item.date) return false;

      const itemDate = new Date(item.date);

      if (Number.isNaN(itemDate.getTime())) return false;

      const recordDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: IST,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(itemDate);

      if (rejectedDateFrom && recordDate < rejectedDateFrom) return false;
      if (rejectedDateTo && recordDate > rejectedDateTo) return false;

      return true;
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}, [timesheets, rejectedDateFrom, rejectedDateTo]);

const allTimesheetRecords = useMemo(() => {
  return timesheets
    .filter((item) => {
      if (!item.date) return false;

      const itemDate = new Date(item.date);

      if (Number.isNaN(itemDate.getTime())) return false;

      const recordDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: IST,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(itemDate);

      if (recordsDateFrom && recordDate < recordsDateFrom) {
        return false;
      }

      if (recordsDateTo && recordDate > recordsDateTo) {
        return false;
      }

      return true;
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}, [timesheets, recordsDateFrom, recordsDateTo]);

const exportAllTimesheetsToExcel = (
  records = allTimesheetRecords,
  fromDate = recordsDateFrom,
  toDate = recordsDateTo
) => {
  if (!records.length) {
    toast.warning("No timesheet records available to export.");
    return;
  }

  const exportData = records.map((item) => {
    const project = getProjectName(
      item.projectId,
      projects,
      item.projectName
    );

    return {
      Date: formatDateTime(item.date),
      "Task Type": item.taskType || "—",
      Project: project || "—",
      "Task / Module": item.task || "—",
      Description: item.description || "—",
      Estimated: formatMinutes(item.estimatedTime),
      "Start Time": formatTime(item.startTime),
      "Break Start Time": formatTime(item.breakTime?.startTime),
      "Break End Time": formatTime(item.breakTime?.endTime), 
      "Break Duration": item.breakTime?.duration == null ? "—" : formatMinutes(item.breakTime.duration),
      "End Time": formatTime(item.endTime),
      "Working Time": formatMinutes(item.totalCompletionTime),
      Efficiency: item.efficiency == null ? "—" : `${item.efficiency}%`,
      "Task Status": item.taskStatus || "Not Started",
      "Approval Status": item.approvalStatus || "Pending",
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(exportData);

  const headerRange = XLSX.utils.decode_range(worksheet["!ref"]);

  // Header styling
  for (let col = headerRange.s.c; col <= headerRange.e.c; col++) {
    const cellAddress = XLSX.utils.encode_cell({
      r: 0,
      c: col,
    });

    if (worksheet[cellAddress]) {
      worksheet[cellAddress].s = {
        font: {
          bold: true,
          color: { rgb: "FFFFFF" },
        },
        fill: {
          patternType: "solid",
          fgColor: { rgb: "14506F" },
        },
        alignment: {
          horizontal: "center",
          vertical: "center",
        },
      };
    }
  }

  // Approval status based row colors
  records.forEach((item, index) => {
    const status = item.approvalStatus || "Pending";

    let backgroundColor = "FEF3C7";

    if (status === "Approved") {
      backgroundColor = "DCFCE7";
    } else if (status === "Rejected") {
      backgroundColor = "FEE2E2";
    }

    const excelRow = index + 1;

    for (let col = 0; col <= headerRange.e.c; col++) {
      const cellAddress = XLSX.utils.encode_cell({
        r: excelRow,
        c: col,
      });

      if (worksheet[cellAddress]) {
        worksheet[cellAddress].s = {
          fill: {
            patternType: "solid",
            fgColor: {
              rgb: backgroundColor,
            },
          },
          alignment: {
            vertical: "center",
          },
        };
      }
    }
  });

  worksheet["!cols"] = [
    { wch: 22 },
    { wch: 15 },
    { wch: 25 },
    { wch: 20 },
    { wch: 40 },
    { wch: 15 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 18 },
  ];

  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    worksheet,
    "My Timesheets"
  );

  const fileName =
    fromDate || toDate
      ? `My_Timesheets_${fromDate || "All"}_to_${toDate || "All"}.xlsx`
      : "My_All_Timesheets.xlsx";

  XLSX.writeFile(workbook, fileName);

  toast.success("Timesheet Excel exported successfully.");
};

const visibleTimesheets = useMemo(
  () =>
    filteredTimesheets.filter(
      (item) => item.approvalStatus !== "Rejected"
    ),
  [filteredTimesheets]
);
const combinedVisibleTimesheets = useMemo(() => {
  const drafts = timesheetDrafts.filter(
    (item) => item.taskStatus !== "Rejected"
  );

  return [...visibleTimesheets, ...drafts].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );
}, [visibleTimesheets, timesheetDrafts]);

const mainExportRecords = useMemo(() => {
  const isWithinDateRange = (date) => {
    if (!date) return false;

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return false;

    const recordDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: IST,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(parsedDate);

    if (dateFrom && recordDate < dateFrom) return false;
    if (dateTo && recordDate > dateTo) return false;

    return true;
  };

  // MongoDB records + Redux saved drafts
  const savedRecords = [
    ...filteredTimesheets,
    ...timesheetDrafts,
  ].filter((item) => isWithinDateRange(item.date));

  // Unsaved inline rows
  const unsavedInlineRecords = inlineRows
    .filter((row) => {
      const form = row.form || {};

      // Blank rows export হবে না
      const hasData =
        form.taskType ||
        form.projectId ||
        form.task ||
        form.description?.trim();

      return hasData && isWithinDateRange(row.date);
    })
    .map((row) => ({
      ...row,
      ...row.form,

      date: row.date,

      projectName:
        row.form?.projectName ||
        getProjectName(row.form?.projectId, projects),

      taskStatus: row.taskStatus || "Not Started",
      approvalStatus: row.approvalStatus || "Pending",
    }));

  return [
    ...savedRecords,
    ...unsavedInlineRecords,
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
}, [
  filteredTimesheets,
  timesheetDrafts,
  inlineRows,
  dateFrom,
  dateTo,
  projects,
]);

  const stats = useMemo(
    () => ({
      total: timesheets.length,
      pending: timesheets.filter((i) => (i.approvalStatus || "Pending") === "Pending").length,
      approved: timesheets.filter((i) => i.approvalStatus === "Approved").length,
      rejected: timesheets.filter((i) => i.approvalStatus === "Rejected").length,
    }),
    [timesheets]
  );

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-3 text-slate-600">
        <RefreshCw className="animate-spin text-sky-600" />
        Loading your timesheets...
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
              <p className="inline-flex items-center gap-2 text-sm font-medium text-amber-200">
                Employee Workspace
              </p>
              <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">
                My Timesheets
              </h1>
              <p className="mt-2 max-w-md text-sm text-sky-100">
                Create tasks and track your working time.
              </p>
            </div>
            <motion.button
  type="button"
  whileHover={{ y: -2 }}
  whileTap={{ scale: 0.96 }}
  onClick={() => setShowRecordsModal(true)}
  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/15 px-5 py-3 text-sm font-bold text-white shadow-lg backdrop-blur-md transition hover:bg-white/25"
>
  <Eye size={18} />
  Show Records
</motion.button>
          </div>

          <div
            className="ts-anim absolute inset-x-0 bottom-0 h-1 bg-[length:200%_100%] [animation:tsGoldFlow_4s_linear_infinite]"
            style={{
              backgroundImage:
                "linear-gradient(90deg,#b45309,#fde68a,#f59e0b,#fef3c7,#b45309)",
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

        {/* ================= TABLE ================= */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_20px_50px_-20px_rgba(15,42,67,0.35)]">
          <div className="flex flex-col gap-4 border-b border-slate-200 bg-gradient-to-r from-white to-sky-50/60 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#0b2f45]">My Timesheet Records</h2>
              <p className="text-sm text-slate-600">{visibleTimesheets.length} record(s)</p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">

<div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-3">
  <div className="flex flex-col gap-1.5">
    <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
      From Date
    </label>
    <input
      type="date"
      value={dateFrom}
      max={dateTo || undefined}
      onChange={(e) => setDateFrom(e.target.value)}
      className={`${inputCls} w-full sm:w-48`}
    />
  </div>

  <div className="flex flex-col gap-1.5">
    <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
      To Date
    </label>
    <input
      type="date"
      value={dateTo}
      min={dateFrom || undefined}
      onChange={(e) => setDateTo(e.target.value)}
      className={`${inputCls} w-full sm:w-48`}
    />
  </div>


<button
  type="button"
  onClick={() =>
    exportAllTimesheetsToExcel(
      mainExportRecords,
      dateFrom,
      dateTo
    )
  }
  disabled={!mainExportRecords.length}
  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
>
  <FileSpreadsheet size={18} />
  Export Excel
</button>

</div>

            </div>
          </div>

          <div className="max-h-[600px] overflow-auto">
  <table className="w-full min-w-[2400px] text-left text-sm text-slate-800">
              <thead className="sticky top-0 z-20 bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">
                <tr>
                  {headings.map((h) => (
                    <th key={h} className="whitespace-nowrap px-4 py-4 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {combinedVisibleTimesheets.length === 0 && displayedInlineRows.length === 0 && (
                  <tr>
                    <td colSpan={13} className="py-20 text-center text-slate-600">
                      No timesheets found.
                    </td>
                  </tr>
                )}

                <AnimatePresence initial={false}>
                  {combinedVisibleTimesheets.map((item, index) => {
                    const locked = item.approvalStatus === "Approved";
                    const project = getProjectName(item.projectId, projects);
                    const activeBreak = item.taskStatus === "On Break" && item.breakTime && !item.breakTime.endTime;
                    const isBusy = (action) => actionId === `${item._id || item.clientTimesheetId}-${action}`;
                    const isEditing = (field) => editing?.id === item._id && editing?.field === field;
                    return (
                      <motion.tr
                        key={item._id || item.clientTimesheetId}
                        layout="position"
                        initial={reduce ? false : { opacity: 0, x: -16 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.35, delay: Math.min(index, 12) * 0.04 }}
                        className={`align-middle transition-colors ${getApprovalRowClass(item)}`}
                      >
                        <td className={`whitespace-nowrap px-4 py-4 font-medium ${getAccent(item)}`}>
                          {formatDateTime(item.date)}
                        </td>
                        <td className="px-4 py-4">{item.taskType}</td>
                        <td className="px-4 py-4">{project || "—"}</td>
                        <td className="px-4 py-4 font-semibold text-[#0b2f45]">{item.task || "—"}</td>
                        <td className="max-w-80 whitespace-normal px-4 py-4">{item.description || "—"}</td>

                        <td className="whitespace-nowrap px-4 py-4">
                          <EditableMinutes
  editing={isEditing("estimatedTime")}
  value={editing || {}}
  onChange={(key, value) =>
    setEditing((prev) => ({ ...prev, [key]: value }))
  }
  display={formatMinutes(item.estimatedTime)}
  min="1"
  saving={savingEdit}
  canEdit={
  !locked &&
  !(item.clientTimesheetId && item.taskStatus === "Completed")
}
  label="estimated time"
  onEdit={() => startEdit(item, "estimatedTime")}
  onSave={() => saveEdit(item)}
  onCancel={() => setEditing(null)}
/>
                        </td>
<td className="whitespace-nowrap px-4 py-4">
  <div className="flex items-center gap-2">
    <span>{formatTime(item.startTime)}</span>

    {!locked && item.taskStatus === "Not Started" && !item.startTime && (
      <ActionButton
        label="Start"
        icon={<Play size={13} />}
        tone="emerald"
        busy={isBusy("start")}
        onClick={() => handleTaskAction(item, "start")}
      />
    )}
  </div>
</td>

<td className="whitespace-nowrap px-4 py-4">
  <div className="flex items-center gap-4">
    {item.breakTime?.startTime && (
      <BreakInfo
        breakTime={item.breakTime}
        currentTime={currentTime}
      />
    )}

    {!locked &&
      item.taskStatus === "In Progress" &&
      !item.breakTime && (
        <ActionButton
          label="Break"
          icon={<Coffee size={13} />}
          tone="amber"
          busy={isBusy("break")}
          onClick={() => handleTaskAction(item, "break")}
        />
      )}

    {!locked && activeBreak && (
      <ResumePlayButton
        busy={isBusy("resume")}
        onClick={() => handleTaskAction(item, "resume")}
      />
    )}
  </div>
</td>

<td className="whitespace-nowrap px-4 py-4">
  <div className="flex items-center gap-2">
    <span>{formatTime(item.endTime)}</span>

    {!locked && item.taskStatus === "In Progress" && !item.endTime && (
      <ActionButton
        label="End"
        icon={<Square size={13} />}
        tone="rose"
        busy={isBusy("end")}
        onClick={() => handleTaskAction(item, "end")}
      />
    )}
  </div>
</td>

                        <td className="whitespace-nowrap px-4 py-4 font-medium">
                          {formatMinutes(item.totalCompletionTime)}
                        </td>

                        <td className="px-4 py-4 font-semibold">
                          {item.efficiency == null ? "—" : `${item.efficiency}%`}
                        </td>

                        <td className="px-4 py-4">
                          <Chip className={getTaskStatusClass(item.taskStatus)}>
                            {item.taskStatus || "Not Started"}
                          </Chip>
                        </td>
                        {/* Action */}
<td className="whitespace-nowrap px-4 py-4 align-middle">
  <button
    type="button"
    onClick={() => handleDeleteTimesheet(item)}
    disabled={actionId === `delete-${item._id || item.clientTimesheetId}`}
    className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 shadow-sm transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
  >
    {actionId === `delete-${item._id || item.clientTimesheetId}` ? (
      <RefreshCw size={15} className="animate-spin" />
    ) : (
      <Trash2 size={15} />
    )}
    Delete
  </button>
</td>
                      </motion.tr>
                    );
                  })}
                  {displayedInlineRows.map((row, rowIndex) => {
  const isAutoRow = row.id === "auto-inline-row";
  const isSaving = savingRowId === row.id;

  return (

<motion.tr
  key={
    row.id === autoInlineRowRef.current?.id
      ? "auto-inline-row"
      : row.id
  }
  initial={{ opacity: 0, y: -12 }}
  animate={{ opacity: 1, y: 0 }}
  exit={{ opacity: 0, y: -12 }}
  transition={{ duration: 0.3 }}
  className="bg-gradient-to-r from-sky-50 to-amber-50"
>

{/* Date */}
<td className="whitespace-nowrap px-4 py-3 shadow-[inset_4px_0_0_0_#f59e0b]">
  <div className="text-sm font-semibold text-slate-800">
    {row.dateTime}
  </div>
</td>

{/* Task Type */}
<td className="px-4 py-3">
  <select
    value={row.form.taskType}
    onChange={(e) =>
      updateInlineRow(row.id, "taskType", e.target.value)
    }
    
    className={`${inputCls} w-full min-w-[160px]`}
  >
    <option value="Project">Project</option>
    <option value="Learning">Learning</option>
    <option value="Training">Training</option>
  </select>
</td>

{/* Project */}
<td className="px-4 py-3">
  <select
    value={row.form.projectId}
    onChange={(e) =>
      updateInlineRow(row.id, "projectId", e.target.value)
    }
    
    className={`${inputCls} w-full min-w-[260px]`}
  >
    <option value="">Select Project</option>

    {projects.map((p) => (
      <option key={p._id} value={p._id}>
        {p.projectName || p.name}
      </option>
    ))}
  </select>
</td>

      {/* Task */}
<td className="px-4 py-3">
  <select
    value={row.form.task}
    onChange={(e) =>
      updateInlineRow(row.id, "task", e.target.value)
    }
    
    className={`${inputCls} w-full min-w-[180px]`}
  >
    {[
      "Testing",
      "Development",
      "Learning",
      "Graphics",
      "Management",
      "Meeting",
    ].map((t) => (
      <option key={t} value={t}>
        {t}
      </option>
    ))}
  </select>
</td>

{/* Description */}
<td className="px-4 py-3">
  <textarea
    rows={2}
    value={row.form.description}
    onChange={(e) =>
      updateInlineRow(row.id, "description", e.target.value)
    }
    placeholder="Enter description"
    className={`${inputCls} w-full`}
    style={{
      resize: "both",
      overflow: "auto",
      minWidth: "300px",
      minHeight: "60px",
      height: "60px",
      maxWidth: "none",
      boxSizing: "border-box",
    }}
  />
</td>

{/* Estimated Time */}
<td className="px-4 py-3">
  <div className="flex min-w-[220px] items-center gap-2">
    <select
      value={row.form.estimatedHours}
      onChange={(e) =>
  updateInlineEstimatedTime(
    row.id,
    "estimatedHours",
    e.target.value,
    row
  )
}
      
      className={`${inputCls} w-full`}
    >
<option value="">Hour</option>
{Array.from({ length: 13 }, (_, i) => i).map((hour) => (
  <option key={hour} value={hour}>
    {hour} hr
  </option>
))}
    </select>

    <select
      value={row.form.estimatedMinutes}
      onChange={(e) =>
  updateInlineEstimatedTime(
    row.id,
    "estimatedMinutes",
    e.target.value,
    row
  )
}
      
      className={`${inputCls} w-full`}
    >
      <option value="">Minute</option>
{Array.from({ length: 60 }, (_, i) => i).map((minute) => (
  <option key={minute} value={minute}>
    {minute} min
  </option>
))}
    </select>
  </div>
</td>



{/* Start */}
<td className="whitespace-nowrap px-4 py-3">
  <div>{formatTime(row.startTime)}</div>

  {(!row.taskStatus || row.taskStatus === "Not Started") &&
    !row.startTime && (
      <ActionButton
        label="Start"
        icon={<Play size={13} />}
        tone="emerald"
        onClick={() => handleInlineTaskAction(row, "start")}
      />
    )}
</td>

{/* Break */}
<td className="whitespace-nowrap px-4 py-3">
  <div className="flex items-center gap-4">

{row.breakTime?.startTime && (
  <BreakInfo
    breakTime={row.breakTime}
    currentTime={currentTime}
  />
)}


    {!isAutoRow &&
      row.taskStatus === "In Progress" &&
      !row.breakTime?.startTime && (
        <ActionButton
          label="Break"
          icon={<Coffee size={13} />}
          tone="amber"
          onClick={() => handleInlineTaskAction(row, "break")}
        />
      )}
{!isAutoRow &&
  row.taskStatus === "On Break" &&
  row.breakTime?.startTime &&
  !row.breakTime?.endTime && (
    <ResumePlayButton
      onClick={() => handleInlineTaskAction(row, "resume")}
    />
  )}
  </div>
</td>

{/* End */}
<td className="whitespace-nowrap px-4 py-3">
  <div>{formatTime(row.endTime)}</div>

  {!isAutoRow &&
    row.taskStatus === "In Progress" &&
    !row.endTime && (
      <ActionButton
        label="End"
        icon={<Square size={13} />}
        tone="rose"
        onClick={() => handleInlineTaskAction(row, "end")}
      />
    )}
</td>

{/* Working Time */}
<td className="whitespace-nowrap px-4 py-3 font-medium">
  {formatMinutes(row.totalCompletionTime)}
</td>

{/* Efficiency */}
<td className="whitespace-nowrap px-4 py-3 font-semibold">
  {row.efficiency == null ? "—" : `${row.efficiency}%`}
</td>

{/* Task Status */}
<td className="whitespace-nowrap px-4 py-3">
  <Chip className={getTaskStatusClass(row.taskStatus)}>
    {row.taskStatus || "Not Started"}
  </Chip>
</td>

{/* Action */}
<td className="whitespace-nowrap px-4 py-3">
  <div className="flex flex-col items-start gap-2">
    <button
      type="button"
      onClick={() => removeInlineRow(row.id)}
      className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
    >
      <Trash2 size={15} />
      Delete
    </button>
  </div>
</td>

    </motion.tr>
  );
})}
{/* Add Task Button - Separate Row */}
<motion.tr
  initial={{ opacity: 0, y: -8 }}
  animate={{ opacity: 1, y: 0 }}
  exit={{ opacity: 0, y: -8 }}
>
  <td className="px-4 py-3">
    <motion.button
      type="button"
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.96 }}
      onClick={addInlineRow}
      className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-sky-700 to-sky-500 px-4 py-2.5 text-sm font-bold text-white shadow-md transition hover:from-sky-800 hover:to-sky-600"
    >
      <Plus size={16} />
      Add Task
    </motion.button>
  </td>

  <td colSpan={12} className="bg-white/60" />
</motion.tr>
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </section>

{/* ================= STACKED TASK NOTIFICATIONS ================= */}

<AnimatePresence initial={false}>
  {notifications
    .filter((notification) => {
      const id = String(notification._id);
      // Reply likhar somoy notification auto-hide hobe na
      return !hiddenNotificationIds.has(id) || replyOpenId === id;
    })
    .map((notification) => {
      const id = String(notification._id);
      const isReplyOpen = replyOpenId === id;

      return (
        <motion.div
          key={id}
          layout="position"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
          className="relative mb-3 overflow-hidden rounded-2xl border border-amber-300 bg-amber-50 shadow-sm dark:border-amber-700 dark:bg-amber-950/30"
        >
          {/* ---------- TOP: CONTENT ---------- */}
          <div className="flex items-start gap-3 p-4 pr-12">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300">
              <Clock3 size={21} />
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-amber-950 dark:text-amber-200">
                {notification.title}
              </h3>

              <p className="mt-1 text-sm leading-relaxed text-amber-900 dark:text-amber-100">
                {notification.message}
              </p>

              {notification.taskAllocationId && (
                <p className="mt-2 text-xs font-medium text-amber-800 dark:text-amber-300">
                  Task:{" "}
                  {notification.taskAllocationId.task ||
                    notification.taskAllocationId.description ||
                    "Assigned Task"}
                </p>
              )}

              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                Due: {formatDateTime(notification.dueDate)}
              </p>
            </div>
          </div>

          {/* ---------- CLOSE (X) ---------- */}
          <button
            type="button"
            onClick={() => handleDismissNotification(notification._id)}
            className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-lg text-amber-800 transition hover:bg-amber-200 dark:text-amber-200 dark:hover:bg-amber-900"
            title="Dismiss notification"
            aria-label="Dismiss notification"
          >
            <X size={18} />
          </button>

          {/* ---------- ACTION ROW: Reply (left) + Acknowledge ---------- */}
          <div className="flex items-center justify-end gap-2 px-4 pb-4">
            <button
              type="button"
              onClick={() => {
                setReplyOpenId(isReplyOpen ? null : id);
                setReplyText("");
              }}
              aria-expanded={isReplyOpen}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-bold shadow-sm transition ${
                isReplyOpen
                  ? "border-sky-600 bg-sky-600 text-white hover:bg-sky-700"
                  : "border-sky-300 bg-white text-sky-700 hover:bg-sky-50"
              }`}
            >
              <MessageSquare size={14} />
              Reply
            </button>

            <button
              type="button"
              onClick={() => handleAcknowledgeNotification(notification._id)}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
              title="Acknowledge notification"
              aria-label="Acknowledge notification"
            >
              <Check size={14} />
              Acknowledge
            </button>
          </div>

          {/* ---------- REPLY SECTION (opens below the notification) ---------- */}
          <AnimatePresence initial={false}>
            {isReplyOpen && (
              <motion.div
                key="reply-section"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <div className="border-t border-amber-200 bg-white/80 p-4">
                  <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <MessageSquare size={15} className="text-sky-600" />
                    Your Reply
                  </label>

                  <textarea
                    autoFocus
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setReplyOpenId(null);
                        setReplyText("");
                      }
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        handleSendNotificationReply(notification._id);
                      }
                    }}
                    disabled={replySending}
                    rows={4}
                    placeholder="Describe why the task is delayed or how much more time it will take..."
                    className="w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200 disabled:opacity-60"
                  />

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">
                      Ctrl + Enter to send · Esc to close
                    </p>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={replySending}
                        onClick={() => {
                          setReplyOpenId(null);
                          setReplyText("");
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>

                      <button
                        type="button"
                        disabled={replySending || !replyText.trim()}
                        onClick={() =>
                          handleSendNotificationReply(notification._id)
                        }
                        className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {replySending ? (
                          <>
                            <RefreshCw size={14} className="animate-spin" />
                            Sending...
                          </>
                        ) : (
                          <>
                            <Send size={14} />
                            Send Reply
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      );
    })}
</AnimatePresence>

{/* ================= REJECTED RECORDS ================= */}
<section className="overflow-hidden rounded-3xl border border-rose-200 bg-white shadow-[0_20px_50px_-20px_rgba(127,29,29,0.2)]">
  <div className="border-b border-rose-200 bg-gradient-to-r from-rose-50 to-orange-50 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-serif text-xl font-bold text-rose-900">
          Rejected Records
        </h2>
        <p className="text-sm text-rose-700">
          {rejectedTimesheets.length} rejected record(s)
        </p>
      </div>

<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
  <div className="flex flex-col gap-1.5">
    <label className="text-xs font-semibold uppercase tracking-wide text-rose-700">
      From Date
    </label>

    <input
      type="date"
      value={rejectedDateFrom}
      max={rejectedDateTo || undefined}
      onChange={(e) => setRejectedDateFrom(e.target.value)}
      className={`${inputCls} w-full sm:w-44`}
    />
  </div>

  <div className="flex flex-col gap-1.5">
    <label className="text-xs font-semibold uppercase tracking-wide text-rose-700">
      To Date
    </label>

    <input
      type="date"
      value={rejectedDateTo}
      min={rejectedDateFrom || undefined}
      onChange={(e) => setRejectedDateTo(e.target.value)}
      className={`${inputCls} w-full sm:w-44`}
    />
  </div>
</div>
    </div>
  </div>

  {rejectedTimesheets.length === 0 ? (
    <div className="py-16 text-center text-sm text-slate-500">
      No rejected timesheets found for the selected date range.
    </div>
  ) : (
    <div className="max-h-[600px] overflow-auto">
  <table className="w-full min-w-[3000px] text-left text-sm text-slate-800">
        <thead className="sticky top-0 z-20 bg-gradient-to-r from-rose-900 to-rose-700 text-xs uppercase tracking-wide text-white">
          <tr>
            {[
              ...headings,
              "Rejection Reason",
              "Action",
              "Comment",
            ].map((heading) => (
              <th
                key={heading}
                className="whitespace-nowrap px-4 py-4 font-semibold"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-rose-100">
          {rejectedTimesheets.map((item) => {
            const isEditingRejected = rejectedEditingId === item._id;
            const isSubmitting = rejectionSubmittingId === item._id;

            const draft = rejectedDrafts[item._id] || {
              estimatedTime: String(item.estimatedTime ?? ""),
              idleTime: String(item.idleTime ?? 0),
            };

            const rejectionHistory = item.rejectionHistory || [];

            const latestRejection =
              rejectionHistory.length > 0
                ? rejectionHistory[rejectionHistory.length - 1]
                : null;

            const latestReason =
              latestRejection?.reason ||
              item.rejectionReason ||
              "No rejection reason available.";
            const project = getProjectName(item.projectId, projects);
            return (
              <motion.tr
                key={item._id || item.clientTimesheetId}
                layout="position"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="align-top bg-rose-50/60 transition-colors hover:bg-rose-100/70"
              >

                {/* Date */}
                <td className="whitespace-nowrap px-4 py-4 font-medium">
                  {formatDateTime(item.date)}
                </td>

                {/* Task Type */}
<td className="whitespace-nowrap px-4 py-4">
  {isEditingRejected ? (
    <select
      value={draft.taskType}
      disabled={isSubmitting}
      onChange={(e) =>
        setRejectedDrafts((prev) => ({
          ...prev,
          [item._id]: {
            ...draft,
            taskType: e.target.value,
          },
        }))
      }
      className={`${inputCls} w-full min-w-[150px]`}
    >
      <option value="Project">Project</option>
      <option value="Learning">Learning</option>
      <option value="Training">Training</option>
    </select>
  ) : (
    item.taskType || "—"
  )}
</td>

                {/* Project */}
                <td className="whitespace-nowrap px-4 py-4">
                  {project || "—"}
                </td>

                {/* Task */}
<td className="whitespace-nowrap px-4 py-4 font-semibold text-[#0b2f45]">
  {isEditingRejected ? (
    <select
      value={draft.task}
      disabled={isSubmitting}
      onChange={(e) =>
        setRejectedDrafts((prev) => ({
          ...prev,
          [item._id]: {
            ...draft,
            task: e.target.value,
          },
        }))
      }
      className={`${inputCls} w-full min-w-[180px]`}
    >
      {[
        "Testing",
        "Development",
        "Learning",
        "Graphics",
        "Management",
        "Meeting",
      ].map((task) => (
        <option key={task} value={task}>
          {task}
        </option>
      ))}
    </select>
  ) : (
    item.task || "—"
  )}
</td>

                {/* Description */}
                <td className="min-w-[300px] whitespace-normal px-4 py-4">
  {isEditingRejected ? (
    <textarea
      rows={3}
      value={draft.description}
      disabled={isSubmitting}
      onChange={(e) =>
        setRejectedDrafts((prev) => ({
          ...prev,
          [item._id]: {
            ...draft,
            description: e.target.value,
          },
        }))
      }
      className={`${inputCls} w-full`}
      placeholder="Update description..."
    />
  ) : (
    <p className="whitespace-pre-wrap">
      {item.description || "—"}
    </p>
  )}
</td>

                {/* Estimated Time */}
                <td className="whitespace-nowrap px-4 py-4">
{isEditingRejected ? (
  <div className="flex min-w-[220px] items-center gap-2">
    <select
      value={draft.estimatedHours}
      disabled={isSubmitting}
      onChange={(e) =>
        setRejectedDrafts((prev) => ({
          ...prev,
          [item._id]: {
            ...draft,
            estimatedHours: e.target.value,
          },
        }))
      }
      className={`${inputCls} w-full`}
    >
{Array.from({ length: 13 }, (_, i) => i).map((hour) => (
  <option key={hour} value={hour}>
    {hour} hr
  </option>
))}
    </select>

    <select
      value={draft.estimatedMinutes}
      disabled={isSubmitting}
      onChange={(e) =>
        setRejectedDrafts((prev) => ({
          ...prev,
          [item._id]: {
            ...draft,
            estimatedMinutes: e.target.value,
          },
        }))
      }
      className={`${inputCls} w-full`}
    >
      {Array.from({ length: 60 }, (_, i) => i).map((minute) => (
  <option key={minute} value={minute}>
    {minute} min
  </option>
))}
    </select>
  </div>
) : (
  <span className="font-semibold">
    {formatMinutes(item.estimatedTime)}
  </span>
)}
                </td>

{/* Start Time */}
<td className="whitespace-nowrap px-4 py-4">
  {isEditingRejected ? (
    <input
      type="datetime-local"
      value={draft.startTime || ""}
      disabled={isSubmitting}
      onChange={(e) =>
        setRejectedDrafts((prev) => ({
          ...prev,
          [item._id]: {
            ...draft,
            startTime: e.target.value,
          },
        }))
      }
      className={`${inputCls} w-full min-w-[220px]`}
    />
  ) : (
    <span>{formatTime(item.startTime) || "—"}</span>
  )}
</td>

                {/* Break */}
                <td className="whitespace-nowrap px-4 py-4">
                  {item.breakTime?.startTime
                    ? formatTime(item.breakTime.startTime)
                    : "—"}
                </td>

{/* End Time */}
<td className="whitespace-nowrap px-4 py-4">
  {isEditingRejected ? (
    <input
      type="datetime-local"
      value={draft.endTime || ""}
      disabled={isSubmitting}
      onChange={(e) =>
        setRejectedDrafts((prev) => ({
          ...prev,
          [item._id]: {
            ...draft,
            endTime: e.target.value,
          },
        }))
      }
      className={`${inputCls} w-full min-w-[220px]`}
    />
  ) : (
    <span>{formatTime(item.endTime) || "—"}</span>
  )}
</td>

                {/* Working Time */}
                <td className="whitespace-nowrap px-4 py-4 font-medium">
                  {formatMinutes(item.totalCompletionTime)}
                </td>

                {/* Efficiency */}
                <td className="whitespace-nowrap px-4 py-4 font-semibold">
                  {item.efficiency == null
                    ? "—"
                    : `${item.efficiency}%`}
                </td>

                {/* Task Status */}
                <td className="whitespace-nowrap px-4 py-4">
                  <Chip className={getStatusClass("Rejected")}>
                    Rejected
                  </Chip>
                </td>

                {/* Latest Rejection Reason */}
                <td className="min-w-[280px] whitespace-normal px-4 py-4">
                  <div className="rounded-lg border border-rose-200 bg-white p-3">
                    <p className="whitespace-pre-wrap text-sm text-rose-900">
                      {latestReason}
                    </p>

                    {latestRejection?.rejectedAt && (
                      <p className="mt-2 text-xs text-slate-500">
                        {formatDateTime(latestRejection.rejectedAt)}
                      </p>
                    )}
                  </div>
                </td>


{/* Action */}
<td className="whitespace-nowrap px-4 py-4">
  <div className="flex items-center gap-2">

    <button
      type="button"
      onClick={() => handleRejectedAccept(item)}
      disabled={isSubmitting || actionId === `delete-${item._id}`}
      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {isSubmitting ? (
        <RefreshCw size={13} className="animate-spin" />
      ) : (
        <CheckCircle2 size={13} />
      )}
      Accept
    </button>

    <button
      type="button"
      onClick={() => {
        if (isEditingRejected) {
          setRejectedEditingId("");
        } else {
          startRejectedUpdate(item);
        }
      }}
      disabled={isSubmitting || actionId === `delete-${item._id}`}
      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {isEditingRejected ? (
        <X size={13} />
      ) : (
        <Pencil size={13} />
      )}
      {isEditingRejected ? "Cancel" : "Update"}
    </button>

    <button
      type="button"
      onClick={() => handleDeleteTimesheet(item)}
      disabled={actionId === `delete-${item._id}` || isSubmitting}
      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {actionId === `delete-${item._id}` ? (
        <RefreshCw size={13} className="animate-spin" />
      ) : (
        <Trash2 size={13} />
      )}
      Delete
    </button>

  </div>

  {isEditingRejected && (
    <p className="mt-2 max-w-[190px] whitespace-normal text-xs text-slate-500">
      Update Task Type, Task, Description, Estimated Time, Start Time or End Time, then click Accept.
    </p>
  )}
</td>

                {/* Comment */}
                <td className="min-w-[280px] px-4 py-4">
                  <input
                    type="text"
                    value={rejectionComments[item._id] || ""}
                    disabled={isSubmitting}
                    onChange={(e) =>
                      setRejectionComments((prev) => ({
                        ...prev,
                        [item._id]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleRejectedComment(item);
                      }
                    }}
                    placeholder="Write your disagreement..."
                    className={`${inputCls} w-full`}
                  />

                  <p className="mt-1.5 text-xs text-slate-500">
                    Press Enter to submit your comment.
                  </p>

                  {isSubmitting && (
                    <span className="mt-2 inline-flex items-center gap-1 text-xs text-rose-700">
                      <RefreshCw size={12} className="animate-spin" />
                      Submitting...
                    </span>
                  )}
                </td>

              </motion.tr>
            );
          })}

        </tbody>
      </table>
    </div>
  )}

</section>

{/* ================= ALL TIMESHEET RECORDS MODAL ================= */}

<AnimatePresence>
  {showRecordsModal && (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setShowRecordsModal(false);
        }
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 20 }}
        transition={{ duration: 0.25 }}
        className="flex max-h-[92vh] w-full max-w-[1600px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >

        {/* Header */}

        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-gradient-to-r from-[#0b2f45] to-[#14506f] p-5 text-white">

          <div>
            <h2 className="text-xl font-bold">
              Show Records
            </h2>

            <p className="mt-1 text-sm text-sky-100">
              {allTimesheetRecords.length} record(s)
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowRecordsModal(false)}
            className="rounded-lg bg-white/15 p-2 text-white transition hover:bg-white/25"
            title="Close"
          >
            <X size={21} />
          </button>

        </div>

        {/* Filters and Export */}
<div className="flex flex-col justify-end gap-4 border-b border-slate-200 bg-slate-50 p-5 xl:flex-row xl:items-end">

  <div className="flex flex-wrap items-end justify-end gap-3">

    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        From Date
      </label>
      <input
        type="date"
        value={recordsDateFrom}
        max={recordsDateTo || undefined}
        onChange={(e) => setRecordsDateFrom(e.target.value)}
        className={`${inputCls} w-full sm:w-48`}
      />
    </div>

    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        To Date
      </label>
      <input
        type="date"
        value={recordsDateTo}
        min={recordsDateFrom || undefined}
        onChange={(e) => setRecordsDateTo(e.target.value)}
        className={`${inputCls} w-full sm:w-48`}
      />
    </div>

    <button
      type="button"
      onClick={() =>
  exportAllTimesheetsToExcel(
    allTimesheetRecords,
    recordsDateFrom,
    recordsDateTo
  )
}
      disabled={!allTimesheetRecords.length}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <FileSpreadsheet size={18} />
      Export Excel
    </button>

  </div>
</div>


        {/* Records Table */}

        <div className="min-h-0 flex-1 overflow-auto">

          <table className="w-full min-w-[2800px] text-left text-sm text-slate-800">

            <thead className="sticky top-0 z-20 bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">

              <tr>
                {[
                  "Date",
                  "Task Type",
                  "Project",
                  "Task / Module",
                  "Description",
                  "Estimated",
                  "Start Time",
                    "Break Start Time",
  "Break End Time",
  "Break Duration",
                  "End Time",
                  "Working Time",
                  "Efficiency",
                  "Task Status",
                  "Approval Status",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="whitespace-nowrap px-4 py-4 font-semibold"
                  >
                    {heading}
                  </th>
                ))}
              </tr>

            </thead>

            <tbody className="divide-y divide-slate-200">

              {allTimesheetRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={15}
                    className="py-20 text-center text-slate-500"
                  >
                    No timesheet records found for the selected date range.
                  </td>
                </tr>
              ) : (
                allTimesheetRecords.map((item, index) => {
                  const project = getProjectName(item.projectId, projects);
                  const approvalStatus =
                    item.approvalStatus || "Pending";

                  return (
                    <motion.tr
                      key={item._id || item.clientTimesheetId}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{
                        duration: 0.2,
                        delay: Math.min(index, 15) * 0.015,
                      }}
                      className={`align-top transition-colors ${
                        getApprovalRowClass(item)
                      }`}
                    >

                      <td className="whitespace-nowrap px-4 py-4 font-medium">
                        {formatDateTime(item.date)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        {item.taskType || "—"}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        {project || "—"}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 font-semibold text-[#0b2f45]">
                        {item.task || "—"}
                      </td>

                      <td className="max-w-[350px] whitespace-normal px-4 py-4">
                        {item.description || "—"}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        {formatMinutes(item.estimatedTime)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        {formatTime(item.startTime)}
                      </td>
                      {/* Break Start Time */}
<td className="whitespace-nowrap px-4 py-4">
  {formatTime(item.breakTime?.startTime)}
</td>

{/* Break End Time */}
<td className="whitespace-nowrap px-4 py-4">
  {formatTime(item.breakTime?.endTime)}
</td>

{/* Break Duration */}
<td className="whitespace-nowrap px-4 py-4 font-medium">
  {item.breakTime?.duration == null
    ? "—"
    : formatMinutes(item.breakTime.duration)}
</td>

                      <td className="whitespace-nowrap px-4 py-4">
                        {formatTime(item.endTime)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 font-medium">
                        {formatMinutes(item.totalCompletionTime)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 font-semibold">
                        {item.efficiency == null
                          ? "—"
                          : `${item.efficiency}%`}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        <Chip
                          className={getTaskStatusClass(item.taskStatus)}
                        >
                          {item.taskStatus || "Not Started"}
                        </Chip>
                      </td>

                      <td className="whitespace-nowrap px-4 py-4">
                        <Chip
                          className={getStatusClass(approvalStatus)}
                        >
                          {approvalStatus}
                        </Chip>
                      </td>

                    </motion.tr>
                  );
                })
              )}

            </tbody>

          </table>

        </div>

        {/* Footer */}

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">

          <p className="text-xs text-slate-500">
            Showing {allTimesheetRecords.length} timesheet record(s)
          </p>

          <button
            type="button"
            onClick={() => setShowRecordsModal(false)}
            className="rounded-lg bg-[#0b2f45] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#14506f]"
          >
            Close
          </button>

        </div>

      </motion.div>
    </motion.div>
  )}
</AnimatePresence>

      </motion.div>
    </div>
  );
}

/* =========================================================
   Small components
   ========================================================= */

// GSAP count-up
function CountUp({ value }) {
  const ref = useRef(null);
  useEffect(() => {
    const obj = { v: 0 };
    const tween = gsap.to(obj, {
      v: value,
      duration: 1.2,
      ease: "power2.out",
      onUpdate: () => {
        if (ref.current) ref.current.textContent = Math.round(obj.v);
      },
    });
    return () => tween.kill();
  }, [value]);
  return <span ref={ref}>0</span>;
}

function StatCard({ label, value, icon, tone, delay }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5 }}
      whileHover={{ y: -4 }}
      className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_10px_30px_-12px_rgba(15,42,67,0.3)]"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-600">{label}</span>
        <span className={`rounded-lg p-2 ${tone}`}>{icon}</span>
      </div>
      <p className="mt-3 font-serif text-3xl font-bold text-[#0b2f45]">
        <CountUp value={value} />
      </p>
      <span className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
    </motion.div>
  );
}

function Chip({ className, children }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/* ---------------------------------------------------------
   BreakInfo
   Break time pill + small instant tooltip with only the
   break duration (e.g. "2 min", "1 hour 2 min").
   Rendered in a portal so table overflow never clips it.
   --------------------------------------------------------- */
const formatBreakDuration = (totalMinutes) => {
  const minutes = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  const parts = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  if (rest > 0 || hours === 0) parts.push(`${rest} min`);

  return parts.join(" ");
};

function BreakInfo({ breakTime, currentTime }) {
  const triggerRef = useRef(null);
  const [pos, setPos] = useState(null);

  const show = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const half = 80; // keeps the small tooltip inside the screen
    const centerX = rect.left + rect.width / 2;
    const left = Math.min(
      Math.max(centerX, half),
      Math.max(half, window.innerWidth - half)
    );
    const placeAbove = rect.top > 60;

    setPos({
      left,
      top: placeAbove ? rect.top - 8 : rect.bottom + 8,
      placeAbove,
      arrowShift: centerX - left,
    });
  }, []);

  const hide = useCallback(() => setPos(null), []);

  // Close on scroll / resize so it never floats away from the pill
  useEffect(() => {
    if (!pos) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [pos, hide]);

  if (!breakTime?.startTime) return null;

  const ongoing = !breakTime.endTime;

  const minutes =
    !ongoing && breakTime.duration != null
      ? Number(breakTime.duration)
      : getBreakDurationMinutes(breakTime, currentTime);

  const durationText = formatBreakDuration(minutes);

  return (
    <>
      <span
        ref={triggerRef}
        tabIndex={0}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        aria-label={`Break ${getBreakTimeRange(breakTime)}, ${durationText}`}
        className="inline-flex cursor-default items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 outline-none transition hover:border-amber-400 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        <Coffee size={13} className="text-amber-600" />
        {getBreakTimeRange(breakTime)}
        {ongoing && (
          <span className="relative flex h-2 w-2">
            <span className="ts-anim absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-orange-500" />
          </span>
        )}
      </span>

      {createPortal(
        <AnimatePresence>
          {pos && (
            <div
              role="tooltip"
              style={{
                position: "fixed",
                left: pos.left,
                top: pos.top,
                transform: pos.placeAbove
                  ? "translate(-50%, -100%)"
                  : "translate(-50%, 0)",
                zIndex: 300,
                pointerEvents: "none",
              }}
            >
              <motion.div
                initial={{ opacity: 0, y: pos.placeAbove ? 4 : -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: "easeOut" }}
                className="relative whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white shadow-lg"
              >
                {durationText}

                <span
                  className={`absolute h-2 w-2 rotate-45 bg-slate-900 ${
                    pos.placeAbove ? "-bottom-1" : "-top-1"
                  }`}
                  style={{ left: `calc(50% + ${pos.arrowShift}px - 4px)` }}
                />
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}

function EditableMinutes({
  editing,
  value,
  onChange,
  display,
  min,
  saving,
  canEdit,
  label,
  onEdit,
  onSave,
  onCancel,
}) {
  if (editing) {
    return (
      <div className="flex min-w-[220px] items-center gap-2">
        <select
          value={value.hours ?? ""}
          onChange={(e) => onChange("hours", e.target.value)}
          disabled={saving}
          autoFocus
          className={`${inputCls} w-full`}
        >
          {Array.from({ length: 13 }, (_, i) => i).map((hour) => (
            <option key={hour} value={hour}>
              {hour} hr
            </option>
          ))}
        </select>

        <select
          value={value.minutes ?? ""}
          onChange={(e) => onChange("minutes", e.target.value)}
          disabled={saving}
          className={`${inputCls} w-full`}
        >
          {Array.from({ length: 60 }, (_, i) => i).map((minute) => (
            <option key={minute} value={minute}>
              {minute} min
            </option>
          ))}
        </select>

        <motion.button
          whileTap={{ scale: 0.9 }}
          type="button"
          onClick={onSave}
          disabled={saving}
          title={`Save ${label}`}
          className="rounded-lg bg-emerald-100 p-1.5 text-emerald-700 hover:bg-emerald-200 disabled:opacity-50"
        >
          {saving ? (
            <RefreshCw size={15} className="animate-spin" />
          ) : (
            <Check size={16} />
          )}
        </motion.button>

        <motion.button
          whileTap={{ scale: 0.9 }}
          type="button"
          onClick={onCancel}
          disabled={saving}
          title="Cancel editing"
          className="rounded-lg bg-rose-100 p-1.5 text-rose-700 hover:bg-rose-200 disabled:opacity-50"
        >
          <X size={16} />
        </motion.button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="font-semibold text-slate-800">{display}</span>

      {canEdit && (
        <button
          type="button"
          onClick={onEdit}
          title={`Edit ${label}`}
          className="rounded-md p-1.5 text-slate-500 transition hover:bg-sky-100 hover:text-sky-700"
        >
          <Pencil size={14} />
        </button>
      )}
    </div>
  );
}

const toneMap = {
  emerald: "bg-emerald-600 text-white hover:bg-emerald-700",
  amber: "bg-amber-500 text-[#0b2f45] hover:bg-amber-400",
  sky: "bg-sky-700 text-white hover:bg-sky-800",
  rose: "bg-rose-600 text-white hover:bg-rose-700",
};

function ActionButton({ label, icon, busy, onClick, tone = "sky", iconOnly = false }) {
  return (
    <motion.button
      type="button"
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      disabled={busy}
      title={label}
      aria-label={label}
      className={`
        inline-flex items-center justify-center
        rounded-lg font-bold shadow-md
        transition-all duration-200
        disabled:cursor-not-allowed disabled:opacity-60
        ${
          iconOnly
            ? "h-9 w-9 p-0"
            : "min-h-10 min-w-[105px] gap-2 px-4 py-2.5 text-sm"
        }
        ${toneMap[tone]}
      `}
    >
      {busy ? (
        <RefreshCw size={16} className="animate-spin" />
      ) : (
        icon
      )}

      {!iconOnly && (busy ? "Saving..." : label)}
    </motion.button>
  );
}

function ResumePlayButton({ onClick, busy }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={busy}
      title="Resume"
      aria-label="Resume task"
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.92 }}
      className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-md shadow-emerald-500/40 ring-2 ring-white transition-shadow hover:shadow-lg hover:shadow-emerald-500/60 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {!busy && (
        <span className="ts-anim absolute inset-0 animate-ping rounded-full bg-emerald-400/40" />
      )}

      <span className="relative">
        {busy ? (
          <RefreshCw size={15} className="animate-spin" />
        ) : (
          <Play size={15} fill="currentColor" className="ml-0.5" />
        )}
      </span>
    </motion.button>
  );
}