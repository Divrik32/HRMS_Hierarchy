import { useEffect, useMemo, useRef, useState } from "react";
import api from "../../api/axios";
import * as XLSX from "xlsx";
import { Download, ChevronDown, X, Search } from "lucide-react";

const STANDARD_WEEK_HOURS = 40;

const STATUS_STYLES = {
  Pending: "bg-amber-100 text-amber-800",
  Approved: "bg-emerald-100 text-emerald-800",
  Missing: "bg-rose-100 text-rose-700",
  "No Timesheets": "bg-rose-100 text-rose-700",
};

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

// =========================================
// IST DATE HELPERS
// =========================================

const getISTDateString = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = {};

  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return `${values.year}-${values.month}-${values.day}`;
};

// =========================================
// PREVIOUS WEEK: MONDAY - SATURDAY
// =========================================

const getPreviousWeekRange = () => {
  const todayString = getISTDateString(new Date());
  const today = new Date(`${todayString}T00:00:00.000Z`);

  const currentMonday = new Date(today);
  const day = currentMonday.getUTCDay();
  const difference = day === 0 ? -6 : 1 - day;

  currentMonday.setUTCDate(currentMonday.getUTCDate() + difference);

  const previousMonday = new Date(currentMonday);
  previousMonday.setUTCDate(previousMonday.getUTCDate() - 7);

  const previousSaturday = new Date(previousMonday);
  previousSaturday.setUTCDate(previousSaturday.getUTCDate() + 5);

  return {
    startDate: previousMonday.toISOString().slice(0, 10),
    endDate: previousSaturday.toISOString().slice(0, 10),
  };
};

const formatDate = (dateString) => {
  if (!dateString) return "";

  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(year, month - 1, day);

  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
};

const formatHours = (value) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "–";

  const totalMinutes = Math.round(value * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const hourLabel = hours <= 1 ? "hr" : "hrs";

  if (hours > 0 && minutes > 0) {
    return `${hours} ${hourLabel} ${minutes} min`;
  }

  if (hours > 0) {
    return `${hours} ${hourLabel}`;
  }

  return `${minutes} min`;
};

const formatMinutes = (value) => {
  const totalMinutes = Math.round(Number(value) || 0);

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0 && minutes > 0) {
    return `${hours} hrs ${minutes} min`;
  }

  if (hours > 0) {
    return `${hours} hrs`;
  }

  return `${minutes} min`;
};

const getEmployeeStatus = (dailySummary = []) => {
  const totalTimesheets = dailySummary.reduce(
    (total, day) => total + (day.totalTimesheets || 0),
    0
  );

  const pendingCount = dailySummary.reduce(
    (total, day) => total + (day.pendingCount || 0),
    0
  );

  if (totalTimesheets === 0) return "Missing";
  if (pendingCount > 0) return "Pending";

  return "Approved";
};

const AllEmployeesTimesheetReportsForHR = () => {
  const [employeeSummary, setEmployeeSummary] = useState([]);
  const [dates, setDates] = useState([]);

  const [dateRange, setDateRange] = useState(() => getPreviousWeekRange());

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // PEOPLE FILTER
  const [selectedIds, setSelectedIds] = useState([]);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [peopleSearch, setPeopleSearch] = useState("");
  const peopleRef = useRef(null);

  // =========================================
  // FETCH REPORT AUTOMATICALLY
  // =========================================

  useEffect(() => {
    const fetchEmployeeSummary = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get(
          "/timesheets/last-week-employee-work-summary",
          {
            params: {
              startDate: dateRange.startDate,
              endDate: dateRange.endDate,
            },
          }
        );

        if (!response.data?.success) {
          throw new Error(
            response.data?.message || "Failed to fetch timesheet report."
          );
        }

        setEmployeeSummary(response.data.employeeSummary || []);
        setDates(response.data.dates || []);
      } catch (err) {
        console.error("Employee Timesheet Report Error:", err);

        setError(
          err.response?.data?.message ||
            err.message ||
            "Failed to load timesheet report."
        );
      } finally {
        setLoading(false);
      }
    };

    if (dateRange.startDate && dateRange.endDate) {
      fetchEmployeeSummary();
    }
  }, [dateRange.startDate, dateRange.endDate]);

  // =========================================
  // CLOSE PEOPLE DROPDOWN ON OUTSIDE CLICK
  // =========================================

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (peopleRef.current && !peopleRef.current.contains(event.target)) {
        setPeopleOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // =========================================
  // DATE RANGE CHANGE
  // =========================================

  const handleDateChange = (field, value) => {
    setDateRange((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // =========================================
  // PEOPLE FILTER LOGIC
  // =========================================

  const allPeople = useMemo(
    () =>
      employeeSummary.map((employee) => ({
        id: employee.employeeId,
        name: employee.employeeName || "",
        empId: employee.empId || "",
      })),
    [employeeSummary]
  );

  const visiblePeople = useMemo(() => {
    const term = peopleSearch.trim().toLowerCase();
    if (!term) return allPeople;

    return allPeople.filter(
      (person) =>
        person.name.toLowerCase().includes(term) ||
        person.empId.toLowerCase().includes(term)
    );
  }, [allPeople, peopleSearch]);

  const selectedPeople = useMemo(
    () => allPeople.filter((person) => selectedIds.includes(person.id)),
    [allPeople, selectedIds]
  );

  // Kono person select na thakle sobar timesheet dekhabe
  const filteredEmployees = useMemo(() => {
    if (selectedIds.length === 0) return employeeSummary;
    return employeeSummary.filter((employee) =>
      selectedIds.includes(employee.employeeId)
    );
  }, [employeeSummary, selectedIds]);

  const allSelected =
    allPeople.length > 0 && selectedIds.length === allPeople.length;

  const togglePerson = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : allPeople.map((person) => person.id));
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setPeopleSearch("");
  };

  const peopleLabel =
    selectedIds.length === 0
      ? "All people"
      : selectedIds.length === 1
        ? "1 person selected"
        : `${selectedIds.length} people selected`;

  // =========================================
  // EXPORT EXCEL
  // =========================================

  const exportAsExcel = () => {
    const exportData = filteredEmployees.map((employee) => {
      const row = {
        Employee: employee.employeeName || "",
        "Employee ID": employee.empId || "",
      };

      dates.forEach((date) => {
        const day = employee.dailySummary?.find((item) => item.date === date);

        const isHoliday =
          day?.holidayName ||
          day?.status === "Govt Holiday" ||
          day?.status === "Company Holiday" ||
          day?.status === "Holiday";

        row[formatDate(date)] = isHoliday
          ? day.holidayName || day.status
          : day?.totalTimesheets > 0
  ? `${formatHours(day.workingHours)} | Break: ${formatMinutes(day.totalBreakMinutes)}`
  : 0;
      });

      const totalHours = employee.totalWorkingHours || 0;

      row.Total = formatHours(totalHours);
      row.Overtime = formatHours(Math.max(0, totalHours - STANDARD_WEEK_HOURS));
      row.Status = getEmployeeStatus(employee.dailySummary);

      return row;
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, "Timesheet Report");

    XLSX.writeFile(
      workbook,
      `Employee_Timesheet_${dateRange.startDate}_to_${dateRange.endDate}.xlsx`
    );
  };

  const weekLabel =
    dates.length > 0
      ? `${formatDate(dates[0])} to ${formatDate(dates[dates.length - 1])}`
      : `${formatDate(dateRange.startDate)} to ${formatDate(
          dateRange.endDate
        )}`;

  return (
    <div className="min-w-0 space-y-5">
      {/* HEADER */}

      <div className="rounded-2xl bg-[#2d7a9c] px-5 py-5 text-white sm:px-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 xl:pt-2">
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">
              Timesheets
            </h1>

            <p className="mt-1 text-sm text-white/90">
              {loading ? "Loading report..." : `Period: ${weekLabel}`}
              {" · "}
              Standard week is {STANDARD_WEEK_HOURS} hours.
            </p>
          </div>

          {/* FILTERS */}
          <div className="flex w-full flex-col gap-3 xl:w-[480px]">
            {/* DATE FILTERS */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex-1">
                <label className="mb-1.5 block text-xs font-semibold text-white/90">
                  From Date
                </label>

                <input
                  type="date"
                  value={dateRange.startDate}
                  max={dateRange.endDate || undefined}
                  onChange={(e) => handleDateChange("startDate", e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/30 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:ring-2 focus:ring-white/60"
                />
              </div>

              <div className="flex-1">
                <label className="mb-1.5 block text-xs font-semibold text-white/90">
                  To Date
                </label>

                <input
                  type="date"
                  value={dateRange.endDate}
                  min={dateRange.startDate || undefined}
                  onChange={(e) => handleDateChange("endDate", e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/30 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:ring-2 focus:ring-white/60"
                />
              </div>
            </div>

            {/* PEOPLE DROPDOWN */}
            <div ref={peopleRef} className="relative">
              <label className="mb-1.5 block text-xs font-semibold text-white/90">
                People
              </label>

              <button
                type="button"
                onClick={() => setPeopleOpen((open) => !open)}
                disabled={loading || allPeople.length === 0}
                aria-haspopup="listbox"
                aria-expanded={peopleOpen}
                className="flex h-10 w-full items-center justify-between rounded-lg border border-white/30 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:ring-2 focus:ring-white/60 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="truncate">{peopleLabel}</span>
                <ChevronDown
                  size={16}
                  className={`shrink-0 text-slate-500 transition-transform ${
                    peopleOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {peopleOpen && (
                <div className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xl">
                  {/* SEARCH */}
                  <div className="relative border-b border-slate-100 p-2">
                    <Search
                      size={14}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={peopleSearch}
                      onChange={(e) => setPeopleSearch(e.target.value)}
                      placeholder="Search people"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-sm outline-none focus:border-[#2d7a9c]"
                    />
                  </div>

                  {/* SELECT ALL */}
                  <label className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 cursor-pointer accent-[#2d7a9c]"
                    />
                    Select all
                  </label>

                  {/* EACH PERSON */}
                  <div className="max-h-56 overflow-y-auto">
                    {visiblePeople.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-slate-500">
                        No people match your search.
                      </p>
                    ) : (
                      visiblePeople.map((person) => (
                        <label
                          key={person.id}
                          className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(person.id)}
                            onChange={() => togglePerson(person.id)}
                            className="h-4 w-4 cursor-pointer accent-[#2d7a9c]"
                          />
                          <span className="truncate">{person.name}</span>
                          {person.empId && (
                            <span className="ml-auto shrink-0 text-xs text-slate-400">
                              {person.empId}
                            </span>
                          )}
                        </label>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* SELECTED PEOPLE PILLS */}
            {selectedPeople.length > 0 && (
              <div className="flex max-h-24 flex-wrap gap-2 overflow-y-auto">
                {selectedPeople.map((person) => (
                  <span
                    key={person.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 py-1 pl-3 pr-2 text-xs font-semibold text-teal-800"
                  >
                    {person.name}
                    <button
                      type="button"
                      onClick={() => togglePerson(person.id)}
                      aria-label={`Remove ${person.name}`}
                      className="flex h-4 w-4 items-center justify-center rounded-full hover:bg-teal-200"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* ACTION BUTTONS */}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={clearSelection}
                disabled={selectedIds.length === 0}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-white/50 px-4 text-sm font-semibold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Clear
              </button>

              <button
                type="button"
                onClick={exportAsExcel}
                disabled={loading || filteredEmployees.length === 0}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download size={16} />
                Export Excel
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* LOADING */}

      {loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#2d7a9c]" />

          <p className="mt-3 text-sm text-slate-500">
            Loading employee timesheets...
          </p>
        </div>
      )}

      {/* ERROR */}

      {!loading && error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
          <p className="text-sm font-medium text-rose-700">{error}</p>
        </div>
      )}

      {/* TABLE */}

      {!loading && !error && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5">
          {filteredEmployees.length === 0 ? (
            <div className="py-12 text-center">
              <p className="font-semibold text-slate-700">
                No employees found
              </p>

              <p className="mt-1 text-sm text-slate-500">
                No employee records are available for this company.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1030px] table-fixed border-collapse">
                <colgroup>
                  <col style={{ width: "220px" }} />

                  {dates.map((date) => (
                    <col key={date} style={{ width: "95px" }} />
                  ))}

                  <col style={{ width: "125px" }} />
                  <col style={{ width: "115px" }} />
                </colgroup>

                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    {/* FIXED EMPLOYEE */}

                    <th className="sticky left-0 z-30 bg-slate-50 px-3 py-4 text-left shadow-[2px_0_5px_rgba(0,0,0,0.05)]">
                      Employee
                    </th>

                    {/* DATE COLUMNS */}

                    {dates.map((date) => (
                      <th
                        key={date}
                        className="bg-slate-50 px-2 py-4 text-center"
                      >
                        {formatDate(date)}
                      </th>
                    ))}

                    {/* FIXED TOTAL */}

                    <th className="sticky right-[115px] z-30 bg-slate-50 px-3 py-4 text-right shadow-[-2px_0_5px_rgba(0,0,0,0.05)]">
                      Total
                    </th>

                    {/* FIXED STATUS */}

                    <th className="sticky right-0 z-30 bg-slate-50 px-3 py-4 text-center">
                      Status
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredEmployees.map((employee, index) => {
                    const totalHours = employee.totalWorkingHours || 0;

                    const overtime = Math.max(
                      0,
                      totalHours - STANDARD_WEEK_HOURS
                    );

                    const status = getEmployeeStatus(employee.dailySummary);

                    return (
                      <tr
                        key={employee.employeeId}
                        className={`text-sm text-slate-800 ${
                          index !== filteredEmployees.length - 1
                            ? "border-b border-slate-100"
                            : ""
                        }`}
                      >
                        {/* FIXED EMPLOYEE */}

                        <td className="sticky left-0 z-20 bg-white px-3 py-4 shadow-[2px_0_5px_rgba(0,0,0,0.05)]">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                              {getInitials(employee.employeeName)}
                            </span>

                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-800">
                                {employee.employeeName}
                              </p>

                              <p className="truncate text-xs text-slate-500">
                                {employee.empId || employee.role || ""}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* DAILY HOURS */}

                        {dates.map((date) => {
                          const day = employee.dailySummary?.find(
                            (item) => item.date === date
                          );

                          const isHoliday =
                            day?.holidayName ||
                            day?.status === "Govt Holiday" ||
                            day?.status === "Company Holiday" ||
                            day?.status === "Holiday";

                          return (
                            <td
                              key={date}
                              className="px-2 py-4 text-center tabular-nums"
                            >
                              {isHoliday ? (
                                <span
                                  title={day.holidayName || day.status}
                                  className="inline-block max-w-[85px] truncate rounded-md bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700"
                                >
                                  {day.status}
                                </span>
                              ) : day?.totalTimesheets > 0 ? (
  <div>
    <span className="block font-medium text-slate-800">
      {formatHours(day.workingHours)}
    </span>

    <span className="mt-1 block text-[10px] text-slate-500">
      Break → {formatMinutes(day.totalBreakMinutes)}
    </span>

    {day.pendingCount > 0 && (
      <span className="mt-1 block text-[10px] text-amber-600">
        Pending
      </span>
    )}
  </div>
) : (
                                <span className="text-slate-400">–</span>
                              )}
                            </td>
                          );
                        })}

                        {/* FIXED TOTAL */}

                        <td className="sticky right-[115px] z-20 bg-white px-3 py-4 text-right shadow-[-2px_0_5px_rgba(0,0,0,0.05)]">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <span className="font-bold tabular-nums text-slate-900">
                              {formatHours(totalHours)}
                            </span>

                            {overtime > 0 && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                +{formatHours(overtime)} OT
                              </span>
                            )}
                          </div>
                        </td>

                        {/* FIXED STATUS */}

                        <td className="sticky right-0 z-20 bg-white px-3 py-4 text-center">
                          <span
                            className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                              STATUS_STYLES[status] ||
                              "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AllEmployeesTimesheetReportsForHR;