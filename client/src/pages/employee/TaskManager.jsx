import { useState, useEffect } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Plus,
  Pencil,
  History,
  Trash2,
  Bell,
  ClipboardList,
  Loader2,
  X,
  MessageSquare,
  ChevronDown,
} from "lucide-react";
import api from "../../api/axios";

/* ---------- constants ---------- */
const H = 36e5,
  M = 6e4;
const PR = ["Critical", "High", "Medium", "Low"];
const ST = ["To Do", "In Progress", "Blocked", "Done"];
const TABS = [
  ["dash", "Dashboard"],
  ["tasks", "Tasks"],
  ["rem", "Reminders"],
  ["esc", "Escalations"],
];
const TASK_TYPES = ["Project", "Learning", "Training"];
const MODULES = ["Testing", "Development", "Learning", "Graphics", "Management", "Meeting"];
const DEFAULT_REMINDER = 60; // minutes before due
const STORE_KEY = "tm_react_demo_v1";
const REMINDER_STORE_KEY = "tm_real_reminders_v1";

function loadReminderState() {
  try {
    return JSON.parse(localStorage.getItem(REMINDER_STORE_KEY)) || {};
  } catch {
    return {};
  }
}
const HOURS = Array.from({ length: 25 }, (_, i) => i);
const MINS = Array.from({ length: 60 }, (_, i) => i);

/* ---------- helpers ---------- */
const uid = () => Math.random().toString(36).slice(2, 9);
const now = () => Date.now();
const fmt = (ms) => new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const loc = (ms) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * M);
  return d.toISOString().slice(0, 16);
};
const fmtEst = (m) => {
  if (m === "" || m == null) return "—";
  const h = Math.floor(m / 60),
    mm = m % 60;
  return (h ? h + "h" : "") + (h && mm ? " " : "") + (mm ? mm + "m" : "") || "0m";
};
const nm = (t) => `${t.project} · ${t.module}`;
const slaH = (t, S) => +t.slaO || S.sla[t.pr];
const slaDl = (t, S) => t.cr + slaH(t, S) * H;

function info(t, S) {
  const n = now(),
    done = t.st === "Done";
  const dl = slaDl(t, S),
    r = S.esc[t.pr];
  return {
    done,
    overdue: !done && n > t.due,
    breach: !done && n > dl,
    escd: !done && n > dl + r.after * H,
    dl,
    remind: !done && !t.ack && n >= t.due - t.rm * M && n >= t.snooze,
    left: dl - n,
  };
}

function dur(ms) {
  const a = Math.abs(ms),
    h = Math.floor(a / H),
    m = Math.floor((a % H) / M);
  return h >= 48 ? Math.round(h / 24) + "d" : h + "h " + m + "m";
}

/* ---------- shared look (same tokens as the Timesheet page) ---------- */
const inputCls =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200 disabled:cursor-not-allowed disabled:opacity-60";

const toneMap = {
  emerald: "bg-emerald-100 text-emerald-800 ring-emerald-300",
  amber: "bg-amber-100 text-amber-800 ring-amber-300",
  rose: "bg-rose-100 text-rose-800 ring-rose-300",
  sky: "bg-sky-100 text-sky-800 ring-sky-300",
  slate: "bg-slate-100 text-slate-700 ring-slate-300",
};

const priorityTone = {
  Critical: "rose",
  High: "amber",
  Medium: "sky",
  Low: "slate",
};

const statusTone = {
  "To Do": "slate",
  "In Progress": "sky",
  Blocked: "rose",
  Done: "emerald",
};

function Chip({ tone = "slate", children, className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${toneMap[tone]} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

function SlaTag({ t, S }) {
  const i = info(t, S);
  if (i.done) return <Chip tone="emerald">Met</Chip>;
  return i.breach ? (
    <Chip tone="rose">Breached {dur(now() - t.due)} ago</Chip>
  ) : (
    <Chip tone={i.left < 2 * H ? "amber" : "emerald"}>{dur(i.left)} left</Chip>
  );
}

function Btn({ children, onClick, disabled, variant = "primary", small = false, title }) {
  const styles = {
    primary:
      "bg-gradient-to-r from-sky-700 to-sky-500 text-white shadow-md hover:from-sky-800 hover:to-sky-600",
    ghost:
      "border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50",
    danger:
      "border border-rose-300 bg-rose-50 text-rose-700 shadow-sm hover:bg-rose-100",
  };
  return (
    <motion.button
      type="button"
      whileHover={disabled ? undefined : { y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
        small ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm"
      } ${styles[variant]}`}
    >
      {children}
    </motion.button>
  );
}

function Panel({ title, subtitle, children, className = "" }) {
  return (
    <section
      className={`overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_20px_50px_-20px_rgba(15,42,67,0.35)] ${className}`}
    >
      {(title || subtitle) && (
        <div className="border-b border-slate-200 bg-gradient-to-r from-white to-sky-50/60 px-5 py-4">
          {title && <h2 className="font-serif text-lg font-bold text-[#0b2f45]">{title}</h2>}
          {subtitle && <p className="text-sm text-slate-600">{subtitle}</p>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

function Field({ label, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        {label}
      </label>
      {children}
    </div>
  );
}

const Muted = ({ children }) => <span className="text-sm text-slate-500">{children}</span>;

// clone-and-modify helper for a state setter
const makeMutate = (setter) => (fn) =>
  setter((prev) => {
    const n = JSON.parse(JSON.stringify(prev));
    fn(n);
    return n;
  });

/* ---------- DEMO data (Reminders tab, Escalations tab, orange banner) ---------- */
function demoSeed() {
  const n = now();
  const t = (type, project, module, desc, as, pr, st, cr, due, pg, est) => ({
    id: uid(),
    type,
    project,
    module,
    desc,
    as,
    pr,
    st,
    cr: n - cr * H,
    due: n + due * H,
    est: est * 60,
    rm: DEFAULT_REMINDER,
    pg,
    ack: 0,
    snooze: 0,
    slaO: "",
    log: [{ t: n - cr * H, m: "Task created" }],
  });
  return {
    team: ["Asha", "Ravi", "Meera", "Karan"],
    sla: { Critical: 4, High: 8, Medium: 24, Low: 72 },
    esc: {
      Critical: { to: "Karan", after: 2 },
      High: { to: "Meera", after: 4 },
      Medium: { to: "Meera", after: 12 },
      Low: { to: "Karan", after: 24 },
    },
    tasks: [
      t("Project", "Payment Gateway", "Development", "Fix payment gateway timeout", "Ravi", "Critical", "In Progress", 6, -1, 60, 8),
      t("Project", "Website Revamp", "Management", "Prepare Q4 board report", "Asha", "High", "In Progress", 3, 5, 40, 6),
      t("Project", "Customer Portal", "Meeting", "Onboard new vendor", "Meera", "Medium", "To Do", 2, 20, 0, 3),
      t("Learning", "Website Revamp", "Graphics", "Update FAQ page", "Ravi", "Low", "To Do", 10, 48, 10, 4),
      t("Training", "Data Migration", "Testing", "Security audit follow-ups", "Karan", "High", "Blocked", 20, -6, 25, 5),
      t("Project", "Mobile App", "Management", "Archive old tickets", "Asha", "Low", "Done", 30, -10, 100, 2),
    ],
  };
}

function loadDemo() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s) return s;
  } catch (e) {}
  return demoSeed();
}

/* ---------- REAL data mapping (backend → UI) ---------- */
const mapAllocation = (item, projects, employees) => {
  const employeeId = item.employeeId?._id || item.employeeId;
  const projectId = item.projectId?._id || item.projectId;
  const st = item.taskStatus || "To Do";

  return {
    id: item._id,
    type: item.taskType,
    project:
      item.projectId?.projectName ||
      projects.find((p) => p._id === projectId)?.projectName ||
      "Unknown Project",
    projectId,
    module: item.task,
    desc: item.description,
    as: employeeId,
    asName:
      item.employeeId?.name ||
      employees.find((e) => e._id === employeeId)?.name ||
      "",
    pr: item.priority,
    st,
    cr: new Date(item.createdAt).getTime(),
    due: new Date(item.dueDate).getTime(),
    est: item.estimatedTime,

    // Backend থেকে আসবে
    startedAt: item.startedAt
      ? new Date(item.startedAt).getTime()
      : null,
    completedAt: item.completedAt
      ? new Date(item.completedAt).getTime()
      : null,

    rm: DEFAULT_REMINDER,
    pg: 0,
    ack: 0,
    snooze: 0,
    slaO: item.slaOverride ?? "",
    log: [{ t: new Date(item.createdAt).getTime(), m: "Task created" }],
  };
};

const getProgress = (t) => {
  console.log("Progress Debug:", {
    status: t.st,
    estimatedTime: t.est,
    startedAt: t.startedAt,
    currentTime: Date.now(),
  });

  if (t.st === "Done") return 100;

  if (t.st !== "In Progress" || !t.startedAt) return 0;

  const estimatedMs = Number(t.est) * M;

  if (estimatedMs <= 0) return 0;

  const elapsedMs = Date.now() - t.startedAt;

  return Math.min(
    100,
    Math.floor((elapsedMs / estimatedMs) * 100)
  );
};

const blankForm = (employees, projects) => ({
  type: TASK_TYPES[0],
  project: projects[0]?._id || "",
  module: MODULES[0],
  desc: "",
  as: employees[0]?._id || "",
  pr: "Medium",
  due: loc(now() + 24 * H),
  estH: "0",
  estM: "0",
  slaO: "",
});

/* ---------- main component ---------- */
export default function TaskManager() {
  const reduce = useReducedMotion();

  // REAL data (Dashboard + Tasks tab) – comes from the backend
  const [S, setS] = useState({
    sla: { Critical: 4, High: 8, Medium: 24, Low: 72 },
    esc: {
      Critical: { to: "", after: 2 },
      High: { to: "", after: 4 },
      Medium: { to: "", after: 12 },
      Low: { to: "", after: 24 },
    },
    tasks: [],
  });
  // DEMO data (Reminders tab, Escalations tab, orange banner)
  const [demo, setDemo] = useState(loadDemo);
  const [reminderState, setReminderState] = useState(loadReminderState);
  useEffect(() => {
    const syncReminderState = () => {
      setReminderState(loadReminderState());
    };

    window.addEventListener(
      "task-reminder-state-updated",
      syncReminderState
    );

    return () => {
      window.removeEventListener(
        "task-reminder-state-updated",
        syncReminderState
      );
    };
  }, []);
  const [tab, setTab] = useState("dash");
  const [fProject, setFProject] = useState("");
  const [fAs, setFAs] = useState("");
  const [fSt, setFSt] = useState("");
  const [form, setForm] = useState(null); // { id: string|null, d: {...} }
  const [logId, setLogId] = useState(null);
  const [, setTick] = useState(0);
  const [employees, setEmployees] = useState([]);
  const [taskPriority, setTaskPriority] = useState(null);
  const [priorityLoading, setPriorityLoading] = useState(false);
  const [prioritySaving, setPrioritySaving] = useState(false);
  const [priorityError, setPriorityError] = useState("");
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [companyNotifications, setCompanyNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const mutate = makeMutate(setS);
  const mutateDemo = makeMutate(setDemo);

  // persist demo data (reminders / escalations)
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(demo));
    } catch (e) {}
  }, [demo]);
  useEffect(() => {
    try {
      localStorage.setItem(
        REMINDER_STORE_KEY,
        JSON.stringify(reminderState)
      );
    } catch (e) {}
  }, [reminderState]);

  // refresh SLA / reminder timers every 30s (not while a dialog is open)
  useEffect(() => {
    const i = setInterval(() => {
      if (!form && !logId) setTick((x) => x + 1);
    }, 30000);
    return () => clearInterval(i);
  }, [form, logId]);

  // load employees, projects and task allocations from the backend
  useEffect(() => {
    const fetchData = async () => {
      try {
        setEmployeesLoading(true);
        setProjectsLoading(true);
        setLoadError("");

        const [employeeRes, projectRes, taskRes] = await Promise.all([
          api.get("/employees/my-subordinates"),
          api.get("/projects/emp"),
          api.get("/task-timesheets"),
        ]);

        const employeeList = employeeRes.data.employees || [];
        const projectList = projectRes.data.projects || [];
        const allocations = taskRes.data.taskAllocations || [];

        setEmployees(employeeList);
        setProjects(projectList);

        const first = employeeList[0]?.name || "";
        const second = employeeList[1]?.name || first;
        setS((prev) => ({
          ...prev,
          tasks: allocations.map((a) => mapAllocation(a, projectList, employeeList)),
          esc: {
            Critical: { ...prev.esc.Critical, to: first },
            High: { ...prev.esc.High, to: second },
            Medium: { ...prev.esc.Medium, to: second },
            Low: { ...prev.esc.Low, to: first },
          },
        }));
      } catch (error) {
        console.error("Failed to fetch task allocation data:", error);
        setLoadError(error.response?.data?.message || "Failed to load task data.");
      } finally {
        setEmployeesLoading(false);
        setProjectsLoading(false);
      }
    };
    fetchData();
  }, []);
  useEffect(() => {
  const fetchTaskPriority = async () => {
    try {
      setPriorityLoading(true);
      setPriorityError("");

      const res = await api.get("/task-priority");

      if (!res.data?.success) {
        throw new Error(
          res.data?.message || "Failed to fetch escalation rules."
        );
      }

      setTaskPriority(res.data.taskPriority);
    } catch (error) {
      console.error("Failed to fetch task priority:", error);

      setPriorityError(
        error.response?.data?.message ||
          error.message ||
          "Failed to load escalation rules."
      );
    } finally {
      setPriorityLoading(false);
    }
  };

  fetchTaskPriority();
}, []);
  // Fetch all notifications belonging to the logged-in employee's company
  useEffect(() => {
    const fetchCompanyNotifications = async () => {
      try {
        setNotificationsLoading(true);
        setNotificationError("");

        const res = await api.get("/notifications/company");

        if (!res.data?.success) {
          throw new Error(
            res.data?.message || "Failed to fetch company notifications."
          );
        }

        setCompanyNotifications(res.data.notifications || []);
      } catch (error) {
        console.error("Failed to fetch company notifications:", error);

        setNotificationError(
          error.response?.data?.message ||
            error.message ||
            "Failed to load notifications."
        );
      } finally {
        setNotificationsLoading(false);
      }
    };

    fetchCompanyNotifications();
  }, []);

  const addLog = (t, m) => t.log.unshift({ t: now(), m });
  const find = (n, id) => n.tasks.find((x) => x.id === id);
  const empName = (id) => employees.find((e) => e._id === id)?.name || "";
  const updatePriorityRule = async (priority, field, value) => {
  try {
    setPrioritySaving(true);
    setPriorityError("");

    const res = await api.put("/task-priority", {
      [priority]: {
        [field]: field === "Time" ? Number(value) : value,
      },
    });

    if (!res.data?.success) {
      throw new Error(
        res.data?.message || "Failed to update escalation rule."
      );
    }

    setTaskPriority(res.data.taskPriority);
  } catch (error) {
    console.error("Update escalation rule error:", error);

    setPriorityError(
      error.response?.data?.message ||
        error.message ||
        "Failed to update escalation rule."
    );

    // Fetch latest saved settings if update fails
    try {
      const res = await api.get("/task-priority");
      if (res.data?.success) {
        setTaskPriority(res.data.taskPriority);
      }
    } catch (fetchError) {
      console.error("Failed to reload escalation rules:", fetchError);
    }
  } finally {
    setPrioritySaving(false);
  }
};
  /* Tasks-tab inline actions.
     NOTE: the backend has no update/delete endpoint yet, so these change the
     list on screen only (they reset on refresh). */
  const upd = (id, k, v) =>
    mutate((n) => {
      const t = find(n, id);
      const shown = k === "as" ? empName(v) : v;
      addLog(t, `${k === "as" ? "Allocated to" : k === "st" ? "Status →" : "Progress →"} ${shown}`);
      t[k] = v;
      if (k === "as") t.asName = shown;
      if (k === "st" && v === "Done") t.pg = 100;
    });
  const del = (id) => mutate((n) => void (n.tasks = n.tasks.filter((x) => x.id !== id)));

  /* Reminders-tab actions (real backend tasks) */

  const ack = (id) => {
    setReminderState((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        acknowledged: true,
        snoozeUntil: 0,
      },
    }));
  };

  const snz = (id) => {
    setReminderState((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        snoozeUntil: now() + H,
      },
    }));
  };

  const openForm = async (id) => {
    // New Task
    if (!id) {
      setForm({ id: null, d: blankForm(employees, projects) });
      return;
    }

    // Edit Task: Fetch latest data from backend
    try {
      setSaving(true);

      const res = await api.get("/task-timesheets");

      if (!res.data?.success) {
        throw new Error(res.data?.message || "Failed to fetch task details.");
      }

      const allocations = res.data.taskAllocations || [];

      const allocation = allocations.find((item) => item._id === id);

      if (!allocation) {
        alert("Task not found. Please refresh the page.");
        return;
      }

      const t = mapAllocation(allocation, projects, employees);

      setForm({
        id,
        d: {
          type: t.type,
          project: t.projectId,
          module: t.module,
          desc: t.desc || "",
          as: t.as,
          pr: t.pr,
          due: loc(t.due),
          estH: String(Math.floor((t.est || 0) / 60)),
          estM: String((t.est || 0) % 60),
          slaO: t.slaO == null ? "" : String(t.slaO),
        },
      });
    } catch (error) {
      console.error("Failed to fetch task details:", error);
      alert(
        error.response?.data?.message ||
        error.message ||
        "Failed to load task details."
      );
    } finally {
      setSaving(false);
    }
  };

  const setF = (k, v) => setForm((f) => ({ ...f, d: { ...f.d, [k]: v } }));

  const saveForm = async () => {
    const d = form.d;

    // Required field validation
    if (!d.as) return alert("Please select an employee.");
    if (!d.type) return alert("Please select task type.");
    if (!d.project) return alert("Please select a project.");
    if (!d.module) return alert("Please select task / module.");
    if (!d.desc.trim()) return alert("Please enter task description.");
    if (!d.pr) return alert("Please select priority.");

    const dueMs = new Date(d.due).getTime();
    if (!Number.isFinite(dueMs)) return alert("Please select a valid due date.");

    const estimatedTime = Number(d.estH || 0) * 60 + Number(d.estM || 0);
    if (!Number.isFinite(estimatedTime) || estimatedTime < 0) {
      return alert("Please enter a valid estimated time.");
    }

    const selectedProject = projects.find((p) => p._id === d.project);
    if (!selectedProject) return alert("Please select a valid project.");

    const payload = {
      employeeId: d.as,
      taskType: d.type,
      projectId: d.project,
      task: d.module,
      description: d.desc.trim(),
      priority: d.pr,
      dueDate: new Date(dueMs).toISOString(),
      estimatedTime,
      slaOverride: d.slaO === "" ? null : Number(d.slaO),
    };
    console.log(form.id);
    /* ----- EDIT: API connected ----- */
    if (form.id) {
      try {
        setSaving(true);
        const res = await api.patch(`/task-timesheets/${form.id}`, payload);
        if (!res.data?.success) {
          throw new Error(res.data?.message || "Task update failed.");
        }

        mutate((n) => {
          const t = find(n, form.id);
          if (!t) return;
          if (t.as !== d.as) {
            addLog(t, "Allocated to " + empName(d.as));
            t.asName = empName(d.as);
          }
          if (t.due !== dueMs) {
            t.ack = 0;
            t.snooze = 0;
          }
          Object.assign(t, {
            type: d.type,
            project: selectedProject.projectName,
            projectId: d.project,
            module: d.module,
            desc: d.desc.trim(),
            as: d.as,
            pr: d.pr,
            due: dueMs,
            est: estimatedTime,
            slaO: d.slaO,
          });
          addLog(t, "Task edited");
        });

        setForm(null);
        alert(res.data.message || "Task updated successfully.");
      } catch (error) {
        console.error("Update task error:", error);
        alert(error.response?.data?.message || error.message || "Failed to update task.");
      } finally {
        setSaving(false);
      }
      return;
    }

    /* ----- CREATE: saved to the backend ----- */
    try {
      setSaving(true);
      const res = await api.post("/task-timesheets", payload);
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Task creation failed.");
      }
      const newTask = mapAllocation(res.data.taskAllocation, projects, employees);
      newTask.log = [{ t: now(), m: "Task created, allocated to " + newTask.asName }];
      setS((prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }));
      setForm(null);
      alert(res.data.message || "Task allocated successfully.");
    } catch (error) {
      console.error("Create task error:", error);
      alert(error.response?.data?.message || error.message || "Failed to create task.");
    } finally {
      setSaving(false);
    }
  };

  const dueCount = S.tasks.filter((t) => {
    const reminder = reminderState[t.id];

    return (
      t.st !== "Done" &&
      !reminder?.acknowledged &&
      now() >= t.due &&
      now() >= (reminder?.snoozeUntil || 0)
    );
  }).length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-white to-sky-50 p-4 text-slate-800 sm:p-6 lg:p-8">
      <style>{`
        @keyframes tmGoldFlow { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
        @media (prefers-reduced-motion: reduce) { .tm-anim { animation: none !important; } }
      `}</style>

      <motion.div
        className={`mx-auto space-y-6 ${tab === "tasks" ? "max-w-[1600px]" : "max-w-7xl"}`}
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      >
        {/* ================= HERO ================= */}
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b2f45] via-[#14506f] to-[#348aaf] p-6 text-white shadow-[0_20px_50px_-15px_rgba(11,47,69,0.6)] sm:p-8">
          <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div>
              <p className="text-sm font-medium text-amber-200">Manager Workspace</p>
              <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">
                Task Manager
              </h1>
              <p className="mt-2 max-w-md text-sm text-sky-100">
                Allocate tasks, track progress and keep SLAs on target.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <nav className="flex flex-wrap gap-1 rounded-xl border border-white/20 bg-white/10 p-1 backdrop-blur-md">
                {TABS.map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTab(k)}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                      k === tab
                        ? "bg-white text-[#0b2f45] shadow"
                        : "text-sky-100 hover:bg-white/15"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </nav>

              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => openForm(null)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/15 px-5 py-3 text-sm font-bold text-white shadow-lg backdrop-blur-md transition hover:bg-white/25"
              >
                <Plus size={18} />
                New task
              </motion.button>
            </div>
          </div>

          <div
            className="tm-anim absolute inset-x-0 bottom-0 h-1 bg-[length:200%_100%] [animation:tmGoldFlow_4s_linear_infinite]"
            style={{
              backgroundImage:
                "linear-gradient(90deg,#b45309,#fde68a,#f59e0b,#fef3c7,#b45309)",
            }}
          />
        </header>

        {/* ================= DUE BANNER ================= */}
        <AnimatePresence>
          {dueCount > 0 && (
            <motion.button
              type="button"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              onClick={() => setTab("rem")}
              className="flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-sm font-semibold text-amber-900 shadow-sm transition hover:bg-amber-100"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Bell size={18} />
              </span>
              {dueCount} reminder{dueCount > 1 ? "s" : ""} due
            </motion.button>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {loadError && (tab === "dash" || tab === "tasks") && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800"
            >
              {loadError}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ================= TABS ================= */}
        <main>
          {tab === "dash" && <Dashboard S={S} employees={employees} />}
          {tab === "tasks" && (
<Tasks
  S={S}
  employees={employees}
  projects={projects}
  fProject={fProject}
  setFProject={setFProject}
  fAs={fAs}
  fSt={fSt}
  setFAs={setFAs}
  setFSt={setFSt}
  upd={upd}
  del={del}
  openForm={openForm}
  openLog={setLogId}
/>
          )}
          {tab === "rem" && (
            <Reminders
              notifications={companyNotifications}
              loading={notificationsLoading}
              error={notificationError}
            />
          )}
          {tab === "esc" && (
<Escalations
  S={S}
  employees={employees}
  employeesLoading={employeesLoading}
  taskPriority={taskPriority}
  priorityLoading={priorityLoading}
  prioritySaving={prioritySaving}
  priorityError={priorityError}
  updatePriorityRule={updatePriorityRule}
/>
)}
        </main>
      </motion.div>

      {/* ================= TASK FORM DIALOG ================= */}
      <AnimatePresence>
        {form && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6"
            onMouseDown={(e) => e.target === e.currentTarget && setForm(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 20 }}
              transition={{ duration: 0.25 }}
              className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4 bg-gradient-to-r from-[#0b2f45] to-[#14506f] px-5 py-4 text-white">
                <h2 className="text-lg font-bold">{form.id ? "Edit" : "New"} task</h2>
                <button
                  type="button"
                  onClick={() => setForm(null)}
                  className="rounded-lg bg-white/15 p-2 text-white transition hover:bg-white/25"
                  title="Close"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid flex-1 gap-4 overflow-y-auto p-5">
                <Field label="Task type">
                  <select
                    className={inputCls}
                    value={form.d.type}
                    onChange={(e) => setF("type", e.target.value)}
                  >
                    {TASK_TYPES.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </Field>

                <Field label="Project name">
                  <select
                    className={inputCls}
                    value={form.d.project}
                    onChange={(e) => setF("project", e.target.value)}
                    disabled={projectsLoading || projects.length === 0}
                  >
                    {projectsLoading ? (
                      <option value="">Loading projects...</option>
                    ) : projects.length === 0 ? (
                      <option value="">No active projects found</option>
                    ) : (
                      projects.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.projectName}
                        </option>
                      ))
                    )}
                  </select>
                </Field>

                <Field label="Task / Module">
                  <select
                    className={inputCls}
                    value={form.d.module}
                    onChange={(e) => setF("module", e.target.value)}
                  >
                    {MODULES.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </Field>

                <Field label="Description">
                  <textarea
                    rows={2}
                    className={inputCls}
                    value={form.d.desc}
                    onChange={(e) => setF("desc", e.target.value)}
                  />
                </Field>

                <Field label="Allocate to">
                  <select
                    className={inputCls}
                    value={form.d.as}
                    onChange={(e) => setF("as", e.target.value)}
                    disabled={employeesLoading}
                  >
                    {employeesLoading ? (
                      <option value="">Loading employees...</option>
                    ) : employees.length === 0 ? (
                      <option value="">No subordinate employees found</option>
                    ) : (
                      employees.map((emp) => (
                        <option key={emp._id} value={emp._id}>
                          {emp.name}
                        </option>
                      ))
                    )}
                  </select>
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Priority">
                    <select
                      className={inputCls}
                      value={form.d.pr}
                      onChange={(e) => setF("pr", e.target.value)}
                    >
                      {PR.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Due date">
                    <input
                      type="datetime-local"
                      className={inputCls}
                      value={form.d.due}
                      onChange={(e) => setF("due", e.target.value)}
                    />
                  </Field>
                </div>

                <Field label="Estimated time">
                  <div className="flex items-center gap-2">
                    <select
                      className={`${inputCls} w-full`}
                      value={form.d.estH}
                      onChange={(e) => setF("estH", e.target.value)}
                    >
                      {HOURS.map((h) => (
                        <option key={h} value={h}>
                          {h} hours
                        </option>
                      ))}
                    </select>
                    <select
                      className={`${inputCls} w-full`}
                      value={form.d.estM}
                      onChange={(e) => setF("estM", e.target.value)}
                    >
                      {MINS.map((m) => (
                        <option key={m} value={m}>
                          {m} minutes
                        </option>
                      ))}
                    </select>
                  </div>
                </Field>

                <Field label="SLA override in hours (blank = priority default)">
                  <input
                    type="number"
                    min="1"
                    className={inputCls}
                    value={form.d.slaO}
                    onChange={(e) => setF("slaO", e.target.value)}
                  />
                </Field>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
                <Btn variant="ghost" onClick={() => setForm(null)}>
                  Cancel
                </Btn>
                <Btn
                  onClick={saveForm}
                  disabled={
                    saving ||
                    employeesLoading ||
                    projectsLoading ||
                    employees.length === 0 ||
                    projects.length === 0
                  }
                >
                  {saving && <Loader2 size={15} className="animate-spin" />}
                  {saving ? "Saving..." : "Save"}
                </Btn>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {logId && <LogDialog S={S} id={logId} onClose={() => setLogId(null)} />}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Dashboard (real data) ---------- */
function StatCard({ label, value, tone }) {
  const color =
    value && tone === "bad"
      ? "text-rose-600"
      : value && tone === "warn"
      ? "text-amber-600"
      : "text-[#0b2f45]";
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      whileHover={{ y: -4 }}
      className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_10px_30px_-12px_rgba(15,42,67,0.3)]"
    >
      <span className="text-sm font-medium text-slate-600">{label}</span>
      <p className={`mt-3 font-serif text-3xl font-bold ${color}`}>{value}</p>
      <span className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
    </motion.div>
  );
}

function Dashboard({ S, employees }) {
  const T = S.tasks,
    I = T.map((t) => info(t, S)),
    c = (f) => I.filter(f).length;
  const stats = [
    ["Total", T.length, ""],
    ["In progress", T.filter((t) => t.st === "In Progress").length, ""],
    ["Overdue", c((i) => i.overdue), "bad"],
    ["SLA breached", c((i) => i.breach), "bad"],
    ["Escalated", c((i) => i.escd), "warn"],
    ["Reminders due", c((i) => i.remind), "warn"],
  ];
  const max = Math.max(1, ...ST.map((s) => T.filter((t) => t.st === s).length));
  const att = T.filter((t) => {
    const i = info(t, S);
    return i.breach || i.overdue;
  }).slice(0, 6);
  const nameOf = (t) => employees.find((e) => e._id === t.as)?.name || t.asName || "Unknown";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {stats.map(([l, v, k]) => (
          <StatCard key={l} label={l} value={v} tone={k} />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="By status">
          <div className="space-y-4">
            {ST.map((s) => {
              const n = T.filter((t) => t.st === s).length;
              return (
                <div key={s} className="flex items-center gap-3">
                  <span className="w-24 text-sm font-medium text-slate-700">{s}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: (n / max) * 100 + "%" }}
                      transition={{ duration: 0.7, ease: "easeOut" }}
                      className="h-full rounded-full bg-gradient-to-r from-sky-700 to-sky-400"
                    />
                  </div>
                  <b className="w-6 text-right text-sm text-[#0b2f45]">{n}</b>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="Workload">
{employees.map((emp) => {
  const openCount = T.filter(
    (t) => t.as === emp._id && t.st !== "Done"
  ).length;

  const closedCount = T.filter(
    (t) => t.as === emp._id && t.st === "Done"
  ).length;

  return (
    <div key={emp._id} className="flex items-center justify-between py-2.5">
      <span className="text-sm font-medium text-slate-800">
        {emp.name}
      </span>

      <div className="flex items-center gap-2">
        <Chip tone={openCount ? "sky" : "slate"}>
          {openCount} open
        </Chip>

        <Chip tone={closedCount ? "emerald" : "slate"}>
          {closedCount} closed
        </Chip>
      </div>
    </div>
  );
})}
        </Panel>

        <Panel title="Needs attention">
          {att.length ? (
            <div className="divide-y divide-slate-200">
              {att.map((t) => (
                <div key={t.id} className="flex items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0 text-sm">
                    <span className="block truncate font-semibold text-[#0b2f45]">{nm(t)}</span>
                    <span className="text-xs text-slate-500">
                      {nameOf(t)} · due {fmt(t.due)}
                    </span>
                  </span>
                  <SlaTag t={t} S={S} />
                </div>
              ))}
            </div>
          ) : (
            <Muted>Nothing overdue 🎉</Muted>
          )}
        </Panel>
      </div>
    </div>
  );
}

/* ---------- Tasks (real data) ---------- */
const rowTone = (t, i) => {
  if (t.st === "Done") return "bg-green-50 hover:bg-green-100";
  if (i.breach || i.overdue) return "bg-red-50 hover:bg-red-100";
  if (t.st === "Blocked") return "bg-orange-50 hover:bg-orange-100";
  return "bg-yellow-50 hover:bg-yellow-100";
};

function Tasks({ S, employees, projects, fProject, setFProject, fAs, setFAs, fSt, setFSt, upd, del, openForm, openLog, }) {
  const L = S.tasks.filter(
    (t) =>
      (!fProject || t.projectId === fProject) &&
      (!fAs || t.as === fAs) &&
      (!fSt || t.st === fSt)
  );
  const heads = [
    "Task type",
    "Project name",
    "Task / Module",
    "Description",
    "Allocate to",
    "Priority",
    "Status",
    "Progress",
    "Due date",
    "Estimated time",
    "SLA",
    "Action",
  ];

  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_20px_50px_-20px_rgba(15,42,67,0.35)]">
      <div className="flex flex-col gap-4 border-b border-slate-200 bg-gradient-to-r from-white to-sky-50/60 p-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-[#0b2f45]">Allocated Tasks</h2>
          <p className="text-sm text-slate-600">
            {L.length} task(s) · change assignee or status inline to allocate and track
          </p>
        </div>

<div className="flex flex-col gap-3 sm:flex-row sm:items-end">
  <Field label="Project">
    <select
      className={`${inputCls} w-full sm:w-52`}
      value={fProject}
      onChange={(e) => setFProject(e.target.value)}
    >
      <option value="">All projects</option>
      {projects.map((project) => (
        <option key={project._id} value={project._id}>
          {project.projectName}
        </option>
      ))}
    </select>
  </Field>

  <Field label="Assignee">
    <select
      className={`${inputCls} w-full sm:w-52`}
      value={fAs}
      onChange={(e) => setFAs(e.target.value)}
    >
      <option value="">All assignees</option>
      {employees.map((emp) => (
        <option key={emp._id} value={emp._id}>
          {emp.name}
        </option>
      ))}
    </select>
  </Field>

  <Field label="Status">
    <select
      className={`${inputCls} w-full sm:w-44`}
      value={fSt}
      onChange={(e) => setFSt(e.target.value)}
    >
      <option value="">All statuses</option>
      {ST.map((p) => (
        <option key={p}>{p}</option>
      ))}
    </select>
  </Field>
</div>
      </div>

      <div className="max-h-[640px] overflow-auto">
        <table className="w-full min-w-[1700px] text-left text-sm text-slate-800">
          <thead className="sticky top-0 z-20 bg-gradient-to-r from-[#0b2f45] to-[#14506f] text-xs uppercase tracking-wide text-white">
            <tr>
              {heads.map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-4 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {L.map((t) => {
              const i = info(t, S);
              const progress = getProgress(t);
              return (
                <tr key={t.id} className={`align-middle transition-colors ${rowTone(t, i)}`}>
                  <td className="whitespace-nowrap px-4 py-4">{t.type}</td>
                  <td className="whitespace-nowrap px-4 py-4 font-semibold text-[#0b2f45]">
                    {t.project}
                  </td>
                  <td className="px-4 py-4">
                    <span className="font-medium">{t.module}</span>
                    {i.escd && (
                      <div className="mt-1">
                        <Chip tone="rose">Escalated → {S.esc[t.pr].to}</Chip>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <div className="max-w-[220px] truncate" title={t.desc}>
                      {t.desc || "—"}
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    <select
                      className={`${inputCls} w-full min-w-[160px]`}
                      value={t.as}
                      onChange={(e) => upd(t.id, "as", e.target.value)}
                    >
                      {!employees.some((e) => e._id === t.as) && (
                        <option value={t.as}>{t.asName || "Unknown"}</option>
                      )}
                      {employees.map((emp) => (
                        <option key={emp._id} value={emp._id}>
                          {emp.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-4">
                    <Chip tone={priorityTone[t.pr] || "slate"}>{t.pr}</Chip>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex flex-col items-start gap-1.5">
                      <Chip tone={statusTone[t.st] || "slate"}>{t.st}</Chip>
                      <select
                        className={`${inputCls} w-full min-w-[140px] py-1.5`}
                        value={t.st}
                        onChange={(e) => upd(t.id, "st", e.target.value)}
                      >
                        {ST.map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td className="px-4 py-4" style={{ minWidth: 150 }}>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={progress}
                        // disabled
                        className="w-24 cursor-default accent-sky-600"
                      />
                      <span className="w-10 text-xs font-semibold text-slate-700">
                        {progress}%
                      </span>
                    </div>
                  </td>
                  <td
                    className={`whitespace-nowrap px-4 py-4 font-medium ${
                      i.overdue ? "text-rose-600" : ""
                    }`}
                  >
                    {fmt(t.due)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 font-semibold">{fmtEst(t.est)}</td>
                  <td className="whitespace-nowrap px-4 py-4" style={{ minWidth: 150 }}>
                    <SlaTag t={t} S={S} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-4">
                    <div className="flex items-center gap-2">
                      <Btn variant="ghost" small onClick={() => openForm(t.id)}>
                        <Pencil size={13} />
                        Edit
                      </Btn>
                      <Btn variant="ghost" small onClick={() => openLog(t.id)}>
                        <History size={13} />
                        Log
                      </Btn>
                      <Btn variant="danger" small onClick={() => del(t.id)} title="Delete">
                        <Trash2 size={13} />
                      </Btn>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!L.length && (
              <tr>
                <td colSpan={12} className="py-20 text-center text-slate-600">
                  <ClipboardList className="mx-auto mb-2 text-slate-400" size={28} />
                  No tasks.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------- Employee replies thread ---------- */
const REPLIES_PREVIEW = 2;

function RepliesThread({ replies, employeeName }) {
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // newest first
  const sorted = [...replies].sort(
    (a, b) =>
      new Date(b.repliedAt || 0).getTime() -
      new Date(a.repliedAt || 0).getTime()
  );

  const visible = expanded ? sorted : sorted.slice(0, REPLIES_PREVIEW);
  const hiddenCount = sorted.length - REPLIES_PREVIEW;
  const initial = (employeeName || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="mt-4 border-t border-slate-900/10 pt-4">
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        title={collapsed ? "Expand replies" : "Minimize replies"}
        className="group flex w-full items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-100 text-sky-700">
          <MessageSquare size={13} />
        </span>
        <h4 className="text-sm font-bold text-[#0b2f45]">Employee replies</h4>
        <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[11px] font-bold leading-none text-white">
          {sorted.length}
        </span>

        <span className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-sky-700 transition group-hover:bg-sky-100">
          {collapsed ? "Expand" : "Minimize"}
          <ChevronDown
            size={14}
            className={`transition-transform ${collapsed ? "" : "rotate-180"}`}
          />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            key="replies-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
      <ul className="mt-3 space-y-3">
        <AnimatePresence initial={false}>
          {visible.map((reply, index) => (
            <motion.li
              key={reply._id || `${reply.repliedAt}-${index}`}
              layout="position"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="flex items-start gap-3"
            >
              <span
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#14506f] to-[#348aaf] text-xs font-bold text-white shadow-sm"
                aria-hidden="true"
              >
                {initial}
              </span>

              <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    {employeeName || "Employee"}
                    {index === 0 && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                        Latest
                      </span>
                    )}
                  </span>
                  <time className="text-xs text-slate-500">
                    {reply.repliedAt ? fmt(new Date(reply.repliedAt).getTime()) : "—"}
                  </time>
                </div>

                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">
                  {reply.message}
                </p>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-3 ml-11 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-100"
        >
          <ChevronDown
            size={14}
            className={`transition-transform ${expanded ? "rotate-180" : ""}`}
          />
          {expanded
            ? "Show fewer replies"
            : `Show ${hiddenCount} older ${hiddenCount === 1 ? "reply" : "replies"}`}
        </button>
      )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Reminders (company-wide backend notifications) ---------- */
function Reminders({ notifications, loading, error }) {
  const L = [...notifications].sort(
    (a, b) =>
      new Date(a.dueDate || a.createdAt).getTime() -
      new Date(b.dueDate || b.createdAt).getTime()
  );

  return (
    <Panel
      title="Reminders"
      subtitle="Notifications for all employees in your company."
    >
      {loading ? (
        <span className="inline-flex items-center gap-2 text-sm text-slate-600">
          <Loader2 size={15} className="animate-spin text-sky-600" />
          Loading company notifications...
        </span>
      ) : error ? (
        <span className="text-sm font-medium text-rose-700">{error}</span>
      ) : L.length ? (
        <div className="grid gap-3">
          {L.map((notification) => {
            const acknowledged = notification.isAcknowledged === true;

            const dueDate = notification.dueDate
              ? new Date(notification.dueDate).getTime()
              : null;

            const isDue = dueDate && now() >= dueDate;

            const task = notification.taskAllocationId || {};

            const employeeName =
              notification.employeeId?.name || "Unknown Employee";

            return (
              <motion.div
                key={notification._id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded-2xl border p-4 sm:p-5 ${
                  acknowledged
                    ? "border-emerald-200 bg-emerald-50"
                    : isDue
                    ? "border-amber-300 bg-amber-50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                {/* ---------- top: details + status ---------- */}
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-0.5 text-sm">
                    <b className="text-[#0b2f45]">{employeeName}</b>
                    <p className="text-slate-600">
                      Task: {task.task || task.description || "Assigned Task"}
                    </p>
                    <p className="font-medium text-slate-700">
                      {notification.title || "Task Due"}
                    </p>
                    <p className="text-slate-600">{notification.message || ""}</p>
                    <p className="pt-1 text-xs text-slate-500">
                      Fires: {dueDate ? fmt(dueDate) : "—"}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {acknowledged ? (
                      <Chip tone="emerald">Acknowledged</Chip>
                    ) : isDue ? (
                      <Chip tone="amber">Snoozed</Chip>
                    ) : (
                      <Chip tone="slate">Scheduled</Chip>
                    )}
                  </div>
                </div>

                {/* ---------- bottom: replies thread (full width) ---------- */}
                {notification.replies?.length > 0 && (
                  <RepliesThread
                    replies={notification.replies}
                    employeeName={employeeName}
                  />
                )}
              </motion.div>
            );
          })}
        </div>
      ) : (
        <Muted>No company notifications found.</Muted>
      )}
    </Panel>
  );
}

/* ---------- Escalations (demo data) ---------- */

function Escalations({
  S,
  mutate,
  employees,
  employeesLoading,
  taskPriority,
  priorityLoading,
  prioritySaving,
  priorityError,
  updatePriorityRule,
}) {
  const L = S.tasks.filter((t) => info(t, S).escd);

  const [timeDraft, setTimeDraft] = useState({});

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel
        title="Escalation rules"
        subtitle="If a task stays open this many hours after its SLA deadline, it escalates to the person below."
      >
        {priorityLoading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
            <Loader2 size={16} className="animate-spin" />
            Loading escalation rules...
          </div>
        ) : !taskPriority ? (
          <p className="py-4 text-sm text-rose-600">
            Failed to load escalation rules.
          </p>
        ) : (
          <>
            {priorityError && (
              <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm text-rose-700">
                {priorityError}
              </p>
            )}

            <div className="divide-y divide-slate-200">
              {PR.map((p) => {
                const config = taskPriority[p] || {};
                const selectedEmployeeId =
                  config.employeeId?._id || config.employeeId || "";

                const selectedEmployee =
                  employees.find(
                    (emp) => emp._id === selectedEmployeeId
                  );

                const selectedEmployeeName =
                  config.employeeId?.name || selectedEmployee?.name;

                return (
                  <div
                    key={p}
                    className="flex flex-wrap items-center gap-3 py-3"
                  >
                    <span className="w-24">
                      <Chip tone={priorityTone[p]}>{p}</Chip>
                    </span>

                    <span className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                      after

                      <input
                        type="number"
                        min="0"
                        value={
                          timeDraft[p] !== undefined
                            ? timeDraft[p]
                            : config.Time ?? 0
                        }
                        className={`${inputCls} w-20`}
                        disabled={prioritySaving}
                        onChange={(e) =>
                          setTimeDraft((prev) => ({
                            ...prev,
                            [p]: e.target.value,
                          }))
                        }
                        onBlur={() => {
                          if (timeDraft[p] === undefined) return;

                          const value = timeDraft[p];
                          setTimeDraft((prev) => {
                            const next = { ...prev };
                            delete next[p];
                            return next;
                          });

                          if (
                            value !== "" &&
                            Number(value) !== config.Time
                          ) {
                            updatePriorityRule(p, "Time", value);
                          }
                        }}
                      />

                      h →

                      <select
                        className={inputCls}
                        value={selectedEmployeeId}
                        disabled={
                          employeesLoading ||
                          employees.length === 0 ||
                          prioritySaving
                        }
                        onChange={(e) =>
                          updatePriorityRule(
                            p,
                            "employeeId",
                            e.target.value || null
                          )
                        }
                      >
                        <option value="">
                          Select employee
                        </option>

                        {selectedEmployeeId &&
                          !selectedEmployee && (
                            <option value={selectedEmployeeId}>
                              {selectedEmployeeName || "Current employee"}
                            </option>
                          )}

                        {employees.map((emp) => (
                          <option key={emp._id} value={emp._id}>
                            {emp.name}
                          </option>
                        ))}
                      </select>
                    </span>
                  </div>
                );
              })}
            </div>

            {prioritySaving && (
              <p className="mt-3 flex items-center gap-2 text-xs text-sky-700">
                <Loader2 size={14} className="animate-spin" />
                Saving escalation rules...
              </p>
            )}
          </>
        )}
      </Panel>

      <Panel title={`Currently escalated (${L.length})`}>
        {L.length ? (
          <div className="divide-y divide-slate-200">
            {L.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <span className="text-sm">
                  <b className="block text-[#0b2f45]">{nm(t)}</b>
                  <span className="text-xs text-slate-500">
                    {employees.find((emp) => emp._id === t.as)?.name ||
    t.asName ||
    "Unknown Employee"} · {t.pr}
                  </span>
                </span>
                <Chip tone="rose">
                  → {S.esc[t.pr].to}
                </Chip>
              </div>
            ))}
          </div>
        ) : (
          <Muted>No active escalations.</Muted>
        )}
      </Panel>
    </div>
  );
}

/* ---------- Log dialog ---------- */
function LogDialog({ S, id, onClose }) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return null;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 20 }}
        transition={{ duration: 0.25 }}
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 bg-gradient-to-r from-[#0b2f45] to-[#14506f] px-5 py-4 text-white">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold">{nm(t)}</h2>
            {t.desc && <p className="mt-1 text-sm text-sky-100">{t.desc}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 p-2 text-white transition hover:bg-white/25"
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-200 overflow-y-auto px-5 py-2">
          {t.log.map((l, k) => (
            <div key={k} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="font-medium text-slate-800">{l.m}</span>
              <span className="shrink-0 text-xs text-slate-500">{fmt(l.t)}</span>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#0b2f45] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#14506f]"
          >
            Close
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}