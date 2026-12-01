
import { useEffect, useState } from "react";
import api from "../../api/axios";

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
  if (typeof value !== "number") return "–";
  return Number(value.toFixed(2));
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

  if (totalTimesheets === 0) {
    return "Missing";
  }

  if (pendingCount > 0) {
    return "Pending";
  }

  return "Approved";
};

const AllEmployeesTimesheetReportsForHR = () => {
  const [employeeSummary, setEmployeeSummary] = useState([]);
  const [dates, setDates] = useState([]);
  const [period, setPeriod] = useState("Last Week (Monday - Saturday)");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchLastWeekSummary = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await api.get(
          "/timesheets/last-week-employee-work-summary"
        );

        if (!response.data?.success) {
          throw new Error(
            response.data?.message || "Failed to fetch timesheet report."
          );
        }

        setEmployeeSummary(response.data.employeeSummary || []);
        setDates(response.data.dates || []);
        setPeriod(
          response.data.period || "Last Week (Monday - Saturday)"
        );
      } catch (err) {
        console.error("Last Week Timesheet Report Error:", err);

        setError(
          err.response?.data?.message ||
            err.message ||
            "Failed to load timesheet report."
        );
      } finally {
        setLoading(false);
      }
    };

    fetchLastWeekSummary();
  }, []);

  const weekLabel =
    dates.length > 0
      ? `${formatDate(dates[0])} to ${formatDate(dates[dates.length - 1])}`
      : period;

  return (
    <div className="space-y-5 min-w-0">
      {/* Banner */}
      <div className="rounded-2xl bg-[#2d7a9c] px-6 py-6 text-white">
        <h1 className="text-3xl font-bold leading-tight">
          Timesheets
        </h1>

        <p className="mt-1 text-sm text-white/90">
          {loading ? "Loading report..." : `Week: ${weekLabel}`}
          {" · "}
          Standard week is {STANDARD_WEEK_HOURS} hours.
        </p>
      </div>

      {/* Loading */}
      {loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#2d7a9c]" />
          <p className="mt-3 text-sm text-slate-500">
            Loading employee timesheets...
          </p>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
          <p className="text-sm font-medium text-rose-700">
            {error}
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      {!loading && !error && (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4 sm:px-6">
          {employeeSummary.length === 0 ? (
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
              <table className="w-full min-w-[1050px] table-fixed border-collapse">
                <colgroup>
                  <col className="w-[22%]" />

                  {dates.map((date) => (
                    <col key={date} className="w-[8%]" />
                  ))}

                  <col className="w-[14%]" />
                  <col className="w-[12%]" />
                </colgroup>

                <thead>
                  <tr className="text-xs font-semibold text-slate-500">
                    <th className="px-3 py-3 text-left">
                      Employee
                    </th>

                    {dates.map((date) => (
                      <th
                        key={date}
                        className="px-2 py-3 text-center"
                      >
                        {formatDate(date)}
                      </th>
                    ))}

                    <th className="px-3 py-3 text-right">
                      Total
                    </th>

                    <th className="px-3 py-3 text-left">
                      Status
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {employeeSummary.map((employee, index) => {
                    const totalHours =
                      employee.totalWorkingHours || 0;

                    const overtime = Math.max(
                      0,
                      totalHours - STANDARD_WEEK_HOURS
                    );

                    const status = getEmployeeStatus(
                      employee.dailySummary
                    );

                    return (
                      <tr
                        key={employee.employeeId}
                        className={`text-sm text-slate-800 ${
                          index !== employeeSummary.length - 1
                            ? "border-b border-slate-100"
                            : ""
                        }`}
                      >
                        {/* Employee */}
                        <td className="px-3 py-3.5">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                              {getInitials(employee.employeeName)}
                            </span>

                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-800">
                                {employee.employeeName}
                              </p>

                              <p className="truncate text-xs text-slate-500">
                                {employee.empId || employee.role || ""}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Daily Hours */}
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
                              className="px-2 py-3.5 text-center tabular-nums"
                            >
                              {isHoliday ? (
                                <div
                                  title={day.holidayName || day.status}
                                  className="mx-auto max-w-[90px] truncate rounded-md bg-blue-50 px-1.5 py-1 text-[10px] font-semibold text-blue-700"
                                >
                                  {day.status}
                                </div>
                              ) : day?.totalTimesheets > 0 ? (
                                <div>
                                  <span className="font-medium text-slate-800">
                                    {formatHours(day.workingHours)}
                                  </span>

                                  {day.pendingCount > 0 && (
                                    <span className="mt-0.5 block text-[10px] text-amber-600">
                                      Pending
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">
                                  –
                                </span>
                              )}
                            </td>
                          );
                        })}

                        {/* Total */}
                        <td className="px-3 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            <span className="font-bold tabular-nums text-slate-900">
                              {formatHours(totalHours)}
                            </span>

                            {overtime > 0 && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                                +{formatHours(overtime)} OT
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="px-3 py-3.5">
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