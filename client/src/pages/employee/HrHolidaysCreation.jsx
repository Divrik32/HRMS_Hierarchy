import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { Pencil, Trash2 } from "lucide-react";
import api from "../../api/axios";

// =====================================================
// CONSTANTS
// =====================================================

const HOLIDAY_TYPES = ["Government", "Company", "Optional"];

const TYPE_STYLES = {
  Government: {
    cell: "bg-rose-100 text-rose-600",
    dot: "bg-rose-600",
    badge: "bg-rose-100 text-rose-600",
  },
  Company: {
    cell: "bg-indigo-100 text-indigo-700",
    dot: "bg-indigo-600",
    badge: "bg-indigo-100 text-indigo-700",
  },
  Optional: {
    cell: "bg-amber-100 text-amber-700",
    dot: "bg-amber-600",
    badge: "bg-amber-100 text-amber-700",
  },
};

const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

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

// =====================================================
// DATE HELPERS
// =====================================================

const pad = (n) => String(n).padStart(2, "0");

const toKey = (year, month, day) =>
  `${year}-${pad(month + 1)}-${pad(day)}`;

const todayKey = () => {
  const d = new Date();

  return toKey(
    d.getFullYear(),
    d.getMonth(),
    d.getDate()
  );
};

const tomorrowKey = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);

  return toKey(
    d.getFullYear(),
    d.getMonth(),
    d.getDate()
  );
};

const parseKey = (key) => {
  const [year, month, day] = key.split("-").map(Number);

  return {
    year,
    month: month - 1,
    day,
  };
};

const eachDate = (start, end) => {
  const out = [];
  let cursor = start;

  while (cursor <= end && out.length < 400) {
    out.push(cursor);

    const { year, month, day } = parseKey(cursor);
    const d = new Date(Date.UTC(year, month, day + 1));

    cursor = toKey(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate()
    );
  }

  return out;
};

const formatLong = (key) => {
  const { year, month, day } = parseKey(key);

  const weekday = new Date(
    Date.UTC(year, month, day)
  ).getUTCDay();

  return `${WEEKDAY_NAMES[weekday]} ${day} ${MONTH_NAMES[month]}`;
};

const formatShort = (key) => {
  const { month, day } = parseKey(key);

  return `${day} ${MONTH_NAMES[month].slice(0, 3)}`;
};

// =====================================================
// PAGE
// =====================================================

const HrHolidaysCreation = () => {
  const { companyId: routeCompanyId } = useParams();
  const [companyId, setCompanyId] = useState("");
  const today = todayKey();
  const todayParts = parseKey(today);

  // =====================================================
  // STATES
  // =====================================================

  const [holidays, setHolidays] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const [view, setView] = useState({
    year: todayParts.year,
    month: todayParts.month,
  });

  const [selectedDate, setSelectedDate] = useState(today);

  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState({
    name: "",
    type: "Company",
    date: today,
  });

  // =====================================================
  // 1. GET ALL HOLIDAYS
  // =====================================================

const loadHolidays = useCallback(async () => {
  try {
    setLoading(true);

    let activeCompanyId = routeCompanyId;
    let holidaysUrl = "";

    // SUPER ADMIN
    if (routeCompanyId) {
      activeCompanyId = routeCompanyId;

      holidaysUrl = `/holidays/company/${activeCompanyId}/all`;
    }

    // HR / HEAD RECRUITER
    else {
      const profileResponse = await api.get("/employees/profile/me");

      const employee = profileResponse.data?.employee;

      activeCompanyId =
        employee?.companyId?._id || employee?.companyId;

      if (!activeCompanyId) {
        throw new Error("Company ID not found in employee profile.");
      }

      holidaysUrl = "/holidays/employee/all";
    }

    if (!activeCompanyId) {
      throw new Error("Company ID not found.");
    }

    setCompanyId(activeCompanyId);

    const { data } = await api.get(holidaysUrl);

    if (data.success) {
      const formattedHolidays = (data.holidays || []).map(
        (holiday) => ({
          id: holiday._id,
          name: holiday.holidayName,
          type: holiday.holidayType,
          startDate: new Date(holiday.date)
            .toISOString()
            .slice(0, 10),
        })
      );

      setHolidays(formattedHolidays);
    }
  } catch (error) {
    console.error("Load Holidays Error:", error);

    toast.error(
      error.response?.data?.message ||
        error.message ||
        "Failed to load holidays."
    );
  } finally {
    setLoading(false);
  }
}, [routeCompanyId]);

  useEffect(() => {
    loadHolidays();
  }, [loadHolidays]);
// =====================================================
// LOAD APPROVED EMPLOYEE LEAVES
// =====================================================

// =====================================================
// LOAD APPROVED EMPLOYEE LEAVES
// =====================================================

const loadLeaves = useCallback(async () => {
  try {
    setLeavesLoading(true);

    // SUPER ADMIN / COMPANY HR API
    const leavesUrl = routeCompanyId
      ? "/leaves/super-admin/all-employee-leaves"
      : "/leaves/all-employee-leaves";

    const { data } = await api.get(leavesUrl);

    if (!data.success) {
      throw new Error(
        data.message || "Failed to load leaves."
      );
    }

    const approvedLeaves = (data.requests || [])
      .filter((leave) => leave.status === "Approved")
      .map((leave) => {
        const employee = leave.employeeId;

        return {
          id: leave._id,
          name: employee?.name || "Unknown Employee",
          empId: employee?.empId || "",
          type: leave.leaveType || "Unpaid Leave",
          dates: (leave.leaveDates || []).map((item) =>
            String(item.date).slice(0, 10)
          ),
        };
      });

    setLeaves(approvedLeaves);

  } catch (error) {
    console.error("Load Leaves Error:", error);

    toast.error(
      error.response?.data?.message ||
        error.message ||
        "Failed to load employee leaves."
    );
  } finally {
    setLeavesLoading(false);
  }
}, [routeCompanyId]);

useEffect(() => {
  loadLeaves();
}, [loadLeaves]);


useEffect(() => {
  loadLeaves();
}, [loadLeaves]);

  // =====================================================
  // 2. DERIVED DATA
  // =====================================================

  const holidayByDate = useMemo(() => {
    const map = {};

    holidays.forEach((holiday) => {
      map[holiday.startDate] = holiday;
    });

    return map;
  }, [holidays]);

// =====================================================
// APPROVED LEAVES BY DATE
// =====================================================
const leavesByDate = useMemo(() => {
  const map = {};

  leaves.forEach((leave) => {
    leave.dates.forEach((date) => {
      if (!map[date]) {
        map[date] = [];
      }

      map[date].push(leave);
    });
  });

  return map;
}, [leaves]);

  // =====================================================
  // 3. CALENDAR DATA
  // =====================================================

  const monthStart = toKey(view.year, view.month, 1);

  const daysInMonth = new Date(
    view.year,
    view.month + 1,
    0
  ).getDate();

  const monthEnd = toKey(
    view.year,
    view.month,
    daysInMonth
  );

  const firstWeekday = new Date(
    view.year,
    view.month,
    1
  ).getDay();

  const monthHolidays = useMemo(
    () =>
      holidays
        .filter(
          (holiday) =>
            holiday.startDate >= monthStart &&
            holiday.startDate <= monthEnd
        )
        .sort((a, b) =>
          a.startDate.localeCompare(b.startDate)
        ),
    [holidays, monthStart, monthEnd]
  );

  const cells = [
    ...Array(firstWeekday).fill(null),
    ...Array.from(
      { length: daysInMonth },
      (_, i) => i + 1
    ),
  ];

  const selectedHoliday = holidayByDate[selectedDate];

  const selectedLeaves = leavesByDate[selectedDate] || [];

  // =====================================================
  // 4. CALENDAR ACTIONS
  // =====================================================

  const changeMonth = (step) => {
    const next = new Date(
      view.year,
      view.month + step,
      1
    );

    setView({
      year: next.getFullYear(),
      month: next.getMonth(),
    });
  };

  const jumpToToday = () => {
    setView({
      year: todayParts.year,
      month: todayParts.month,
    });

    setSelectedDate(today);

    setEditing(null);

    setForm({
      name: "",
      type: "Company",
      date: tomorrowKey(),
    });
  };

  const handleSelectDate = (date) => {
    setSelectedDate(date);

    if (!editing) {
      setForm((prev) => ({
        ...prev,
        date,
      }));
    }
  };

  // =====================================================
  // 5. RESET FORM
  // =====================================================

  const resetForm = () => {
    setEditing(null);

    setForm({
      name: "",
      type: "Company",
      date: selectedDate >= tomorrowKey()
        ? selectedDate
        : tomorrowKey(),
    });
  };

  // =====================================================
  // 6. EDIT HOLIDAY
  // =====================================================

  const startEdit = (holiday) => {
    if (holiday.type === "Government") {
      toast.error("Government holidays cannot be edited.");
      return;
    }

    setEditing(holiday);

    setSelectedDate(holiday.startDate);

    setForm({
      name: holiday.name,
      type: holiday.type,
      date: holiday.startDate,
    });

    const { year, month } = parseKey(holiday.startDate);

    setView({ year, month });
  };

  // =====================================================
  // 7. CREATE / UPDATE HOLIDAY
  // =====================================================

  const handleSubmit = async (e) => {
    e.preventDefault();

    const name = form.name.trim();

    if (!name) {
      toast.error("Please enter a holiday name.");
      return;
    }

    if (!form.date) {
      toast.error("Please select a holiday date.");
      return;
    }

    if (form.date < tomorrowKey()) {
      toast.error(
        "Holiday cannot be created or moved to today or a past date."
      );
      return;
    }

    if (!HOLIDAY_TYPES.includes(form.type)) {
      toast.error("Invalid holiday type.");
      return;
    }

    if (editing && editing.type === "Government") {
      toast.error("Government holidays cannot be edited.");
      return;
    }

    if (!companyId) {
      toast.error("Company ID not found.");
      return;
    }

    try {
      setSubmitting(true);

      if (editing) {
        // UPDATE API
        const { data } = await api.patch(
          `/holidays/${companyId}/holiday/${editing.id}`,
          {
            holidayName: name,
            holidayType: form.type,
            date: form.date,
          }
        );

        if (!data.success) {
          throw new Error(data.message || "Update failed.");
        }

        toast.success("Holiday updated successfully.");
      } else {
        // CREATE API
        const { data } = await api.post(
          `/holidays/${companyId}`,
          {
            holidays: [
              {
                holidayName: name,
                holidayType: form.type,
                date: form.date,
              },
            ],
          }
        );

        if (!data.success) {
          throw new Error(data.message || "Creation failed.");
        }

        toast.success("Holiday added successfully.");
      }

      await loadHolidays();

      setSelectedDate(form.date);

      const { year, month } = parseKey(form.date);

      setView({ year, month });

      setEditing(null);

      setForm({
        name: "",
        type: "Company",
        date: form.date >= tomorrowKey()
          ? form.date
          : tomorrowKey(),
      });
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Failed to save holiday."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // =====================================================
  // 8. DELETE HOLIDAY
  // =====================================================

  const deleteHoliday = async (holiday) => {
    if (holiday.type === "Government") {
      toast.error("Government holidays cannot be deleted.");
      return;
    }

    if (!window.confirm(`Delete "${holiday.name}"?`)) {
      return;
    }

    try {
      setDeletingId(holiday.id);

      const { data } = await api.delete(
        `/holidays/${companyId}/holiday/${holiday.id}`
      );

      if (!data.success) {
        throw new Error(data.message || "Delete failed.");
      }

      setHolidays((prev) =>
        prev.filter((item) => item.id !== holiday.id)
      );

      if (editing?.id === holiday.id) {
        setEditing(null);

        setForm({
          name: "",
          type: "Company",
          date: selectedDate >= tomorrowKey()
            ? selectedDate
            : tomorrowKey(),
        });
      }

      toast.success("Holiday deleted successfully.");
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Failed to delete holiday."
      );
    } finally {
      setDeletingId(null);
    }
  };

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <div className="space-y-5 min-w-0">

      {/* BANNER */}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#2d7a9c] px-6 py-6 text-white">
        <div>
          <h1 className="text-3xl font-bold leading-tight">
            Holiday calendar
          </h1>

          <p className="mt-1 text-sm text-white/90">
            Click a day to see who's out, then add or edit company holidays.
          </p>
        </div>

        <button
          type="button"
          onClick={jumpToToday}
          className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100"
        >
          Jump to today
        </button>
      </div>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[1.6fr_1fr]">

        {/* =============================================
            LEFT: CALENDAR
        ============================================= */}

        <div className="min-w-0 self-start rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">

          {/* MONTH HEADER */}

          <div className="mb-4 flex items-center justify-between">

            <button
              type="button"
              onClick={() => changeMonth(-1)}
              title="Previous month"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-lg text-slate-600 transition hover:bg-slate-200"
            >
              ‹
            </button>

            <div className="text-center">
              <h2 className="text-base font-bold text-slate-900">
                {MONTH_NAMES[view.month]} {view.year}
              </h2>

              <p className="text-xs text-slate-500">
                {monthHolidays.length}{" "}
                {monthHolidays.length === 1
                  ? "holiday"
                  : "holidays"}{" "}
                this month
              </p>
            </div>

            <button
              type="button"
              onClick={() => changeMonth(1)}
              title="Next month"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-lg text-slate-600 transition hover:bg-slate-200"
            >
              ›
            </button>

          </div>

          {/* WEEKDAYS */}

          <div className="mb-1 grid grid-cols-7 text-center text-xs font-medium text-slate-500">
            {WEEK_DAYS.map((day) => (
              <div key={day} className="py-2">
                {day}
              </div>
            ))}
          </div>

          {/* CALENDAR DAYS */}

          <div className="grid grid-cols-7 gap-y-1">

            {cells.map((day, index) => {
              if (!day) {
                return <div key={`blank-${index}`} />;
              }

              const key = toKey(
                view.year,
                view.month,
                day
              );

              const weekday =
                (firstWeekday + day - 1) % 7;

              const isWeekend =
                weekday === 0 || weekday === 6;

              const holiday = holidayByDate[key];

              const style = holiday
                ? TYPE_STYLES[holiday.type]
                : null;

              const isToday = key === today;
              const isSelected = key === selectedDate;

              const outCount =
                (leavesByDate[key] || []).length;

              return (
                <div key={key} className="flex justify-center">

                  <button
                    type="button"
                    onClick={() => handleSelectDate(key)}
                    title={holiday?.name || formatLong(key)}
                    className={`relative flex h-12 w-full max-w-[86px] flex-col items-center justify-center rounded-xl text-sm font-semibold transition ${
                      holiday
                        ? `${style.cell} hover:brightness-95`
                        : isWeekend
                        ? "text-slate-500 hover:bg-slate-100"
                        : "text-slate-900 hover:bg-slate-100"
                    } ${
                      isToday
                        ? "ring-2 ring-indigo-600 ring-offset-2"
                        : isSelected
                        ? "bg-slate-100 ring-1 ring-slate-300"
                        : ""
                    }`}
                  >
                    {day}

                    {holiday && (
                      <span
                        className={`absolute bottom-1.5 h-1 w-1 rounded-full ${style.dot}`}
                      />
                    )}

                    {outCount > 0 && (
                      <span className="absolute right-1.5 top-0.5 text-[9px] font-semibold text-slate-500">
                        {outCount} out
                      </span>
                    )}
                  </button>

                </div>
              );
            })}

          </div>

          {/* LEGEND */}

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">

            <span className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-rose-600" />
              Government
            </span>

            <span className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
              Company
            </span>

            <span className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-amber-600" />
              Optional
            </span>

            <span className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-slate-500" />
              Outlined day is today
            </span>

          </div>

          {/* MONTH HOLIDAYS */}

          <h3 className="mb-1 mt-6 text-sm font-bold text-slate-900">
            Holidays in {MONTH_NAMES[view.month]}
          </h3>

          {loading ? (
            <p className="py-4 text-sm text-slate-400">
              Loading holidays...
            </p>
          ) : monthHolidays.length === 0 ? (
            <p className="py-4 text-sm text-slate-400">
              No holidays this month.
            </p>
          ) : (

            <div className="divide-y divide-slate-100">

              {monthHolidays.map((holiday) => (

                <div
                  key={holiday.id}
                  className="flex items-center justify-between gap-3 py-3"
                >

                  <button
                    type="button"
                    onClick={() => handleSelectDate(holiday.startDate)}
                    className="min-w-0 text-left"
                  >
                    <p className="truncate text-sm font-medium text-slate-900">
                      {holiday.name}
                    </p>

                    <p className="text-xs text-slate-500">
                      {formatShort(holiday.startDate)}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-2">

                    {holiday.type !== "Government" && (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(holiday)}
                          title="Edit holiday"
                          disabled={!!deletingId || submitting}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50"
                        >
                          <Pencil size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => deleteHoliday(holiday)}
                          title="Delete holiday"
                          disabled={deletingId === holiday.id || submitting}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        >
                          {deletingId === holiday.id ? (
                            <span className="block h-[14px] w-[14px] animate-spin rounded-full border-2 border-red-400 border-t-transparent" />
                          ) : (
                            <Trash2 size={14} />
                          )}
                        </button>
                      </>
                    )}

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        TYPE_STYLES[holiday.type]?.badge ||
                        "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {holiday.type}
                    </span>

                  </div>

                </div>

              ))}

            </div>
          )}

        </div>

        {/* =============================================
            RIGHT SIDE
        ============================================= */}

        <div className="min-w-0 space-y-5">

          {/* SELECTED DAY */}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">

            <h2 className="text-base font-bold text-slate-900">
              {formatLong(selectedDate)}
            </h2>

            {selectedHoliday ? (

              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">

                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {selectedHoliday.name}
                  </p>

                  <p className="text-xs text-slate-500">
                    {formatShort(selectedHoliday.startDate)}
                  </p>
                </div>

                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                    TYPE_STYLES[selectedHoliday.type]?.badge
                  }`}
                >
                  {selectedHoliday.type}
                </span>

              </div>

            ) : (

              <p className="mt-4 text-sm text-slate-500">
                No holiday on this day.
              </p>

            )}

            {/* OUT ON LEAVE */}
{/* OUT ON LEAVE */}

<h3 className="mb-1 mt-6 text-sm font-bold text-slate-900">
  Out on leave
</h3>

{leavesLoading ? (

  <p className="py-3 text-sm text-slate-400">
    Loading employee leaves...
  </p>

) : selectedLeaves.length === 0 ? (

  <p className="py-3 text-sm text-slate-400">
    Nobody is on leave.
  </p>

) : (

  <div className="divide-y divide-slate-100">

    {selectedLeaves.map((leave) => (

      <div
        key={`${leave.id}-${selectedDate}`}
        className="flex items-center justify-between gap-3 py-3"
      >

        <div className="min-w-0">

          <p className="truncate text-sm font-semibold text-slate-900">
            {leave.name}
          </p>

          <p className="text-xs text-slate-500">
            {leave.empId && `${leave.empId} · `}
            {leave.type}
          </p>

        </div>

        <span className="shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
          On leave
        </span>

      </div>

    ))}

  </div>

)}

          </div>

          {/* ADD / EDIT HOLIDAY */}

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
          >

            <h2 className="mb-4 text-base font-bold text-slate-900">
              {editing ? "Edit holiday" : "Add a holiday"}
            </h2>

            {/* NAME */}

            <label
              htmlFor="holidayName"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Name
            </label>

            <input
              id="holidayName"
              type="text"
              value={form.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  name: e.target.value,
                })
              }
              placeholder="e.g. Company retreat"
              maxLength={80}
              required
              disabled={submitting}
              className="mb-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
            />

            {/* TYPE */}

            <label
              htmlFor="holidayType"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Type
            </label>

            <select
              id="holidayType"
              value={form.type}
              onChange={(e) =>
                setForm({
                  ...form,
                  type: e.target.value,
                })
              }
              disabled={submitting}
              className="mb-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
            >
              {HOLIDAY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            {/* DATE */}

            <label
              htmlFor="holidayDate"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Holiday date
            </label>

            <input
              id="holidayDate"
              type="date"
              value={form.date}
              min={editing ? undefined : tomorrowKey()}
              onChange={(e) =>
                setForm({
                  ...form,
                  date: e.target.value,
                })
              }
              required
              disabled={submitting}
              className="mb-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
            />

            {/* BUTTONS */}

            <div className="flex flex-wrap items-center gap-2">

              <button
                type="submit"
                disabled={submitting || !!deletingId}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? "Please wait..."
                  : editing
                  ? "Save changes"
                  : "Add holiday"}
              </button>

              {editing && (
                <button
                  type="button"
                  onClick={resetForm}
                  disabled={submitting}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
              )}

            </div>

            <p className="mt-3 text-xs text-slate-500">
              {editing
                ? "Update the holiday details."
                : "Holiday cannot be created for today or a past date."}
            </p>

          </form>

        </div>

      </div>
    </div>
  );
};

export default HrHolidaysCreation;