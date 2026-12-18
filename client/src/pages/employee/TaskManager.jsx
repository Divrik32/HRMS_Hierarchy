import { useState, useEffect } from "react";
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

function SlaTag({ t, S }) {
  const i = info(t, S);
  if (i.done) return <span className="tag ok">Met</span>;
  return i.breach ? (
    <span className="tag bad">
      Breached {dur(now() - t.due)} ago
    </span>
  ) : (
    <span className={"tag " + (i.left < 2 * H ? "warn" : "ok")}>
      {dur(i.left)} left
    </span>
  );
}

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
    asName: item.employeeId?.name || employees.find((e) => e._id === employeeId)?.name || "",
    pr: item.priority,
    st,
    cr: new Date(item.createdAt).getTime(),
    due: new Date(item.dueDate).getTime(),
    est: item.estimatedTime,
    rm: DEFAULT_REMINDER,
    pg: st === "Done" ? 100 : 0,
    ack: 0,
    snooze: 0,
    slaO: item.slaOverride ?? "",
    log: [{ t: new Date(item.createdAt).getTime(), m: "Task created" }],
  };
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

/* ---------- styles ---------- */
const CSS = `
.tm{--bg:#f6f7f9;--card:#fff;--tx:#1b1f27;--mut:#6a7280;--bd:#e2e5ea;--ac:#3b5bdb;--acx:#fff;--ok:#2f9e44;--warn:#e8890c;--bad:#d6336c;
background:var(--bg);color:var(--tx);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;min-height:100vh}
@media (prefers-color-scheme:dark){.tm{--bg:#14161a;--card:#1d2026;--tx:#e8eaee;--mut:#97a0ae;--bd:#2d323b;--ac:#748ffc;--acx:#10131a;--ok:#51cf66;--warn:#fbb040;--bad:#f06595}}
.tm *{box-sizing:border-box}
.tm header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:14px 20px;background:var(--card);border-bottom:1px solid var(--bd)}
.tm h1{font-size:18px;margin:0}
.tm nav{display:flex;gap:4px;flex-wrap:wrap}
.tm nav button{background:none;border:0;color:var(--mut);padding:7px 12px;border-radius:8px;cursor:pointer;font:inherit}
.tm nav button.on{background:var(--ac);color:var(--acx)}
.tm main{max-width:1100px;margin:0 auto;padding:20px}
.tm main.wide{max-width:1600px}
.tm .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.tm .card{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:14px}
.tm .stat b{display:block;font-size:26px}.tm .stat span{color:var(--mut);font-size:12px}
.tm .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
.tm h2{font-size:15px;margin:0 0 10px}
.tm .wrap{overflow-x:auto}
.tm table{width:100%;border-collapse:collapse;min-width:1300px}
.tm th,.tm td{text-align:left;padding:8px;border-bottom:1px solid var(--bd);vertical-align:middle}
.tm th{color:var(--mut);font-weight:600;font-size:12px}
.tm input,.tm select,.tm textarea,.tm button{font:inherit;color:var(--tx)}
.tm input,.tm select,.tm textarea{background:var(--bg);border:1px solid var(--bd);border-radius:7px;padding:6px 8px;max-width:100%}
.tm .btn{background:var(--ac);color:var(--acx);border:0;border-radius:8px;padding:7px 13px;cursor:pointer}
.tm .btn:disabled{opacity:.55;cursor:not-allowed}
.tm .btn.g{background:none;color:var(--tx);border:1px solid var(--bd)}
.tm .btn.s{padding:3px 8px;font-size:12px}
.tm .tag{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;border:1px solid var(--bd)}
.tm table .tag{white-space:nowrap}
.tm .ok{color:var(--ok)}.tm .warn{color:var(--warn)}.tm .bad{color:var(--bad)}
.tm .bar{height:8px;background:var(--bd);border-radius:4px;overflow:hidden}.tm .bar i{display:block;height:100%;background:var(--ac)}
.tm .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.tm .line{display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--bd)}
.tm .mut{color:var(--mut);font-size:12px}
.tm .overlay{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;z-index:50}
.tm .dlg{background:var(--card);color:var(--tx);border:1px solid var(--bd);border-radius:14px;width:min(460px,92vw);max-height:92vh;overflow-y:auto;padding:18px}
.tm label{display:block;margin:8px 0 3px;font-size:12px;color:var(--mut)}
.tm .dlg input,.tm .dlg select,.tm .dlg textarea{width:100%}
.tm .banner{background:var(--warn);color:#000;padding:8px 20px;font-weight:600;cursor:pointer}
.tm .clip{max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;

/* ---------- main component ---------- */
export default function TaskManager() {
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
  const [fAs, setFAs] = useState("");
  const [fSt, setFSt] = useState("");
  const [form, setForm] = useState(null); // { id: string|null, d: {...} }
  const [logId, setLogId] = useState(null);
  const [, setTick] = useState(0);
  const [employees, setEmployees] = useState([]);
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
    <div className="tm">
      <style>{CSS}</style>

      {dueCount > 0 && (
        <div className="banner" onClick={() => setTab("rem")}>
          🔔 {dueCount} reminder{dueCount > 1 ? "s" : ""} due
        </div>
      )}

      <header>
        <h1>✅ Task Manager</h1>
        <nav>
          {TABS.map(([k, l]) => (
            <button key={k} className={k === tab ? "on" : ""} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </nav>
        <button className="btn" onClick={() => openForm(null)}>
          + New task
        </button>
      </header>

      <main className={tab === "tasks" ? "wide" : ""}>
        {loadError && (tab === "dash" || tab === "tasks") && (
          <p className="bad" style={{ marginTop: 0 }}>
            {loadError}
          </p>
        )}
        {tab === "dash" && <Dashboard S={S} employees={employees} />}
        {tab === "tasks" && (
          <Tasks
            S={S}
            employees={employees}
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
        {tab === "esc" && <Escalations S={demo} mutate={mutateDemo} />}
      </main>

      {form && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setForm(null)}>
          <div className="dlg">
            <h2>{form.id ? "Edit" : "New"} task</h2>

            <label>Task type</label>
            <select value={form.d.type} onChange={(e) => setF("type", e.target.value)}>
              {TASK_TYPES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>

            <label>Project name</label>
            <select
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

            <label>Task / Module</label>
            <select value={form.d.module} onChange={(e) => setF("module", e.target.value)}>
              {MODULES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>

            <label>Description</label>
            <textarea rows={2} value={form.d.desc} onChange={(e) => setF("desc", e.target.value)} />

            <label>Allocate to</label>
            <select value={form.d.as} onChange={(e) => setF("as", e.target.value)} disabled={employeesLoading}>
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

            <label>Priority</label>
            <select value={form.d.pr} onChange={(e) => setF("pr", e.target.value)}>
              {PR.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>

            <label>Due date</label>
            <input type="datetime-local" value={form.d.due} onChange={(e) => setF("due", e.target.value)} />

            <label>Estimated time</label>
            <div className="row" style={{ marginBottom: 0, flexWrap: "nowrap" }}>
              <select value={form.d.estH} onChange={(e) => setF("estH", e.target.value)}>
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {h} hours
                  </option>
                ))}
              </select>
              <select value={form.d.estM} onChange={(e) => setF("estM", e.target.value)}>
                {MINS.map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </div>

            <label>SLA override in hours (blank = priority default)</label>
            <input
              type="number"
              min="1"
              value={form.d.slaO}
              onChange={(e) => setF("slaO", e.target.value)}
            />

            <div className="row" style={{ marginTop: 14, justifyContent: "flex-end" }}>
              <button className="btn g" onClick={() => setForm(null)}>
                Cancel
              </button>
              <button
                className="btn"
                onClick={saveForm}
                disabled={saving || employeesLoading || projectsLoading || employees.length === 0 || projects.length === 0}
              >
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {logId && <LogDialog S={S} id={logId} onClose={() => setLogId(null)} />}
    </div>
  );
}

/* ---------- Dashboard (real data) ---------- */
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
    <>
      <div className="grid">
        {stats.map(([l, v, k]) => (
          <div className="card stat" key={l}>
            <b className={v ? k : ""}>{v}</b>
            <span>{l}</span>
          </div>
        ))}
      </div>
      <div className="two">
        <div className="card">
          <h2>By status</h2>
          {ST.map((s) => {
            const n = T.filter((t) => t.st === s).length;
            return (
              <div className="line" key={s}>
                <span style={{ width: 100 }}>{s}</span>
                <div className="bar" style={{ flex: 1, alignSelf: "center" }}>
                  <i style={{ width: (n / max) * 100 + "%" }} />
                </div>
                <b>{n}</b>
              </div>
            );
          })}
        </div>
        <div className="card">
          <h2>Workload</h2>
          {employees.length ? (
            employees.map((emp) => {
              const a = T.filter((t) => t.as === emp._id && t.st !== "Done").length;
              return (
                <div className="line" key={emp._id}>
                  <span>{emp.name}</span>
                  <span>{a} open</span>
                </div>
              );
            })
          ) : (
            <span className="mut">No employees found.</span>
          )}
        </div>
        <div className="card">
          <h2>Needs attention</h2>
          {att.length ? (
            att.map((t) => (
              <div className="line" key={t.id}>
                <span>
                  {nm(t)}
                  <br />
                  <span className="mut">
                    {nameOf(t)} · due {fmt(t.due)}
                  </span>
                </span>
                <SlaTag t={t} S={S} />
              </div>
            ))
          ) : (
            <span className="mut">Nothing overdue 🎉</span>
          )}
        </div>
      </div>
    </>
  );
}

/* ---------- Tasks (real data) ---------- */
function Tasks({ S, employees, fAs, fSt, setFAs, setFSt, upd, del, openForm, openLog }) {
  const L = S.tasks.filter((t) => (!fAs || t.as === fAs) && (!fSt || t.st === fSt));
  return (
    <>
      <div className="row">
        <select value={fAs} onChange={(e) => setFAs(e.target.value)}>
          <option value="">All assignees</option>
          {employees.map((emp) => (
            <option key={emp._id} value={emp._id}>
              {emp.name}
            </option>
          ))}
        </select>
        <select value={fSt} onChange={(e) => setFSt(e.target.value)}>
          <option value="">All statuses</option>
          {ST.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <span className="mut">Change assignee or status inline to allocate and track.</span>
      </div>
      <div className="card wrap">
        <table>
          <thead>
            <tr>
              <th>Task type</th>
              <th>Project name</th>
              <th>Task / Module</th>
              <th>Description</th>
              <th>Allocate to</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Progress</th>
              <th style={{ whiteSpace: "nowrap" }}>Due date</th>
              <th style={{ whiteSpace: "nowrap" }}>Estimated time</th>
              <th>SLA</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {L.map((t) => {
              const i = info(t, S);
              return (
                <tr key={t.id}>
                  <td>{t.type}</td>
                  <td>
                    <b>{t.project}</b>
                  </td>
                  <td>
                    {t.module}
                    {i.escd && (
                      <>
                        <br />
                        <span className="tag bad">Escalated → {S.esc[t.pr].to}</span>
                      </>
                    )}
                  </td>
                  <td>
                    <div className="clip" title={t.desc}>
                      {t.desc || "—"}
                    </div>
                  </td>
                  <td>
                    <select value={t.as} onChange={(e) => upd(t.id, "as", e.target.value)}>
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
                  <td>{t.pr}</td>
                  <td>
                    <select value={t.st} onChange={(e) => upd(t.id, "st", e.target.value)}>
                      {ST.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ width: 110 }}>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="10"
                      value={t.pg}
                      style={{ width: 80, padding: 0 }}
                      onChange={(e) => upd(t.id, "pg", +e.target.value)}
                    />{" "}
                    {t.pg}%
                  </td>
                  <td className={i.overdue ? "bad" : ""} style={{ whiteSpace: "nowrap" }}>
                    {fmt(t.due)}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtEst(t.est)}</td>
                  <td style={{ whiteSpace: "nowrap", minWidth: 150 }}>
                    <SlaTag t={t} S={S} />
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn g s" onClick={() => openForm(t.id)}>
                      Edit
                    </button>{" "}
                    <button className="btn g s" onClick={() => openLog(t.id)}>
                      Log
                    </button>{" "}
                    <button className="btn g s" onClick={() => del(t.id)}>
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
            {!L.length && (
              <tr>
                <td colSpan={12} className="mut">
                  No tasks.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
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
    <div className="card">
      <h2>Reminders</h2>

      <p className="mut">
        Notifications for all employees in your company.
      </p>

      {loading ? (
        <span className="mut">Loading company notifications...</span>
      ) : error ? (
        <span className="bad">{error}</span>
      ) : L.length ? (
        L.map((notification) => {
          const acknowledged =
            notification.isAcknowledged === true;

          const dueDate = notification.dueDate
            ? new Date(notification.dueDate).getTime()
            : null;

          const isDue = dueDate && now() >= dueDate;

          const task = notification.taskAllocationId || {};

          const employeeName =
            notification.employeeId?.name || "Unknown Employee";

          return (
            <div className="line" key={notification._id}>
              <span>
                <b>{employeeName}</b>

                <br />

                <span className="mut">
                  Task: {task.task || task.description || "Assigned Task"}
                </span>

                <br />

                <span className="mut">
                  {notification.title || "Task Due"}
                </span>

                <br />

                <span className="mut">
                  {notification.message || ""}
                </span>

                <br />

                <span className="mut">
                  Fires: {dueDate ? fmt(dueDate) : "—"}
                </span>
              </span>

              <span>
                {acknowledged ? (
                  <span className="tag ok">Acknowledged</span>
                ) : isDue ? (
                  <span className="tag warn">Snoozed</span>
                ) : (
                  <span className="tag">Scheduled</span>
                )}
              </span>
            </div>
          );
        })
      ) : (
        <span className="mut">
          No company notifications found.
        </span>
      )}
    </div>
  );
}

/* ---------- Escalations (demo data) ---------- */
function Escalations({ S, mutate }) {
  const L = S.tasks.filter((t) => info(t, S).escd);
  return (
    <div className="two">
      <div className="card">
        <h2>Escalation rules</h2>
        <p className="mut">
          If a task stays open this many hours after its SLA deadline, it escalates to the person below.
        </p>
        {PR.map((p) => (
          <div className="line" key={p}>
            <b style={{ width: 70 }}>{p}</b>
            <span>
              after{" "}
              <input
                type="number"
                min="0"
                value={S.esc[p].after}
                style={{ width: 60 }}
                onChange={(e) => mutate((n) => void (n.esc[p].after = +e.target.value))}
              />{" "}
              h →{" "}
              <select value={S.esc[p].to} onChange={(e) => mutate((n) => void (n.esc[p].to = e.target.value))}>
                {S.team.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </span>
          </div>
        ))}
      </div>
      <div className="card">
        <h2>Currently escalated ({L.length})</h2>
        {L.length ? (
          L.map((t) => (
            <div className="line" key={t.id}>
              <span>
                <b>{nm(t)}</b>
                <br />
                <span className="mut">
                  {t.as} · {t.pr}
                </span>
              </span>
              <span className="tag bad">→ {S.esc[t.pr].to}</span>
            </div>
          ))
        ) : (
          <span className="mut">No active escalations.</span>
        )}
      </div>
    </div>
  );
}

/* ---------- Log dialog ---------- */
function LogDialog({ S, id, onClose }) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dlg">
        <h2>{nm(t)}</h2>
        {t.desc && <p className="mut">{t.desc}</p>}
        {t.log.map((l, k) => (
          <div className="line" key={k}>
            <span>{l.m}</span>
            <span className="mut">{fmt(l.t)}</span>
          </div>
        ))}
        <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}