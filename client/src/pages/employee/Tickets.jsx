import { useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshCw,
  Ticket,
  Mail,
  Search,
  CalendarDays,
  X,
  Eye,
  PlusCircle,
  Check,
  ChevronDown,
  Users,
  Clock,
  UserRound,
  SearchX,
} from "lucide-react";
import api from "../../api/axios";

const formatExtraTime = (minutes = 0) => {
  const value = Number(minutes) || 0;
  const hours = Math.floor(value / 60);
  const remainingMinutes = value % 60;

  if (hours && remainingMinutes) return `${hours}h ${remainingMinutes}m`;
  if (hours) return `${hours}h`;
  return `${remainingMinutes}m`;
};

const formatDate = (dateString) => {
  if (!dateString) return "—";

  const [year, month, day] = dateString.split("-");
  if (!year || !month || !day) return dateString;

  return `${day}/${month}/${year}`;
};

const getInitials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

const Tickets = () => {
  const [ledgers, setLedgers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  // People multi-select
  const [peopleSearch, setPeopleSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const peopleRef = useRef(null);
  const peopleSearchRef = useRef(null);

  const [selectedLedger, setSelectedLedger] = useState(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [addTicketLedger, setAddTicketLedger] = useState(null);
  const [selectedTicketCount, setSelectedTicketCount] = useState(1);
  const [addingLedgerId, setAddingLedgerId] = useState(null);

  const fetchLedgers = async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      const { data } = await api.get(
        "/comp-off-new/company/ledgers",
        { withCredentials: true }
      );

      setLedgers(Array.isArray(data?.data) ? data.data : []);
    } catch (err) {
      console.error(
        "Failed to fetch Comp-Off Ledgers:",
        err.response?.data || err
      );

      setError(
        err.response?.data?.message ||
          "Failed to load Comp-Off ledger details."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLedgers();
  }, []);

  // Close dropdown on outside click / Escape
  useEffect(() => {
    if (!peopleOpen) return;

    const handleClick = (e) => {
      if (peopleRef.current && !peopleRef.current.contains(e.target)) {
        setPeopleOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setPeopleOpen(false);
    };

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [peopleOpen]);

  useEffect(() => {
    if (peopleOpen) {
      const t = setTimeout(() => peopleSearchRef.current?.focus(), 30);
      return () => clearTimeout(t);
    }
  }, [peopleOpen]);

  // All unique people from ledgers
  const people = useMemo(() => {
    const map = new Map();

    ledgers.forEach((ledger) => {
      const emp = ledger.employeeId;
      if (emp?._id && !map.has(emp._id)) {
        map.set(emp._id, {
          id: emp._id,
          name: emp.name || "Employee",
          email: emp.email || "",
          empId: emp.empId || "",
        });
      }
    });

    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [ledgers]);

  const peopleById = useMemo(() => {
    const map = new Map();
    people.forEach((p) => map.set(p.id, p));
    return map;
  }, [people]);

  const visiblePeople = useMemo(() => {
    const value = peopleSearch.trim().toLowerCase();
    if (!value) return people;

    return people.filter(
      (p) =>
        p.name.toLowerCase().includes(value) ||
        p.email.toLowerCase().includes(value) ||
        p.empId.toLowerCase().includes(value)
    );
  }, [people, peopleSearch]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const allVisibleSelected =
    visiblePeople.length > 0 &&
    visiblePeople.every((p) => selectedSet.has(p.id));
  const someVisibleSelected =
    !allVisibleSelected && visiblePeople.some((p) => selectedSet.has(p.id));

  const togglePerson = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(visiblePeople.map((p) => p.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        visiblePeople.forEach((p) => next.add(p.id));
        return [...next];
      });
    }
  };

  const clearPeople = () => {
    setSelectedIds([]);
    setPeopleSearch("");
  };

  const filteredLedgers = useMemo(() => {
    if (selectedIds.length === 0) return ledgers;

    const set = new Set(selectedIds);
    return ledgers.filter((ledger) => set.has(ledger.employeeId?._id));
  }, [ledgers, selectedIds]);

  const summary = useMemo(() => {
    return filteredLedgers.reduce(
      (acc, ledger) => {
        acc.tickets += Number(ledger.compOffTickets?.pending || 0);
        return acc;
      },
      { tickets: 0 }
    );
  }, [filteredLedgers]);

  const reportDates = useMemo(() => {
    if (!selectedLedger) return [];

    return [...(selectedLedger.dates || [])]
      .filter((item) => {
        if (startDate && item.date < startDate) return false;
        if (endDate && item.date > endDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [selectedLedger, startDate, endDate]);

  const reportTotalMinutes = useMemo(
    () =>
      reportDates.reduce(
        (sum, item) => sum + (Number(item.extraMinutes) || 0),
        0
      ),
    [reportDates]
  );

  const openReports = (ledger) => {
    setSelectedLedger(ledger);
    setStartDate("");
    setEndDate("");
  };

  const openAddTicketPopup = (ledger) => {
    setAddTicketLedger(ledger);
    setSelectedTicketCount(1);
  };

  const handleAddToBalance = async () => {
    if (!addTicketLedger) return;

    const employee = addTicketLedger.employeeId;
    const pendingTickets = Number(
      addTicketLedger.compOffTickets?.pending || 0
    );

    if (
      !employee?._id ||
      selectedTicketCount < 1 ||
      selectedTicketCount > pendingTickets
    ) {
      return;
    }

    try {
      setAddingLedgerId(addTicketLedger._id);

      const { data } = await api.post(
        "/comp-off-new/employee/add",
        {
          employeeId: employee._id,
          tickets: selectedTicketCount,
        },
        { withCredentials: true }
      );

      alert(data?.message || "Comp-Off balance updated successfully.");

      setAddTicketLedger(null);
      setSelectedTicketCount(1);

      await fetchLedgers(true);
    } catch (err) {
      console.error(
        "Failed to add Comp-Off balance:",
        err.response?.data || err
      );

      alert(
        err.response?.data?.message ||
          "Failed to add Comp-Off tickets to balance."
      );
    } finally {
      setAddingLedgerId(null);
    }
  };

  const triggerLabel =
    selectedIds.length === 0
      ? "All people"
      : selectedIds.length === 1
      ? "1 person selected"
      : `${selectedIds.length} people selected`;

  return (
    <div className="min-h-screen bg-slate-100/70">
      <style>{`
        @keyframes tk-rise {
          from { opacity: 0; transform: translateY(14px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes tk-pop {
          from { opacity: 0; transform: translateY(-6px) scale(0.98); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes tk-pill {
          from { opacity: 0; transform: scale(0.8); }
          to   { opacity: 1; transform: scale(1); }
        }
        @keyframes tk-fade {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes tk-modal {
          from { opacity: 0; transform: translateY(18px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes tk-bar {
          0%   { transform: translateX(-100%); }
          100% { transform: translateX(250%); }
        }
        @keyframes tk-float {
          0%, 100% { transform: translateY(0); }
          50%      { transform: translateY(-8px); }
        }
        .tk-rise  { animation: tk-rise 0.5s cubic-bezier(.22,.8,.3,1) both; }
        .tk-pop   { animation: tk-pop 0.16s ease-out both; transform-origin: top; }
        .tk-pill  { animation: tk-pill 0.2s cubic-bezier(.3,1.4,.5,1) both; }
        .tk-fade  { animation: tk-fade 0.2s ease-out both; }
        .tk-modal { animation: tk-modal 0.25s cubic-bezier(.22,.8,.3,1) both; }
        .tk-bar   { animation: tk-bar 1.1s ease-in-out infinite; }
        .tk-float { animation: tk-float 7s ease-in-out infinite; }
        .tk-scroll::-webkit-scrollbar { width: 6px; }
        .tk-scroll::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 9999px; }
        .tk-scroll::-webkit-scrollbar-track { background: transparent; }
        @media (prefers-reduced-motion: reduce) {
          .tk-rise, .tk-pop, .tk-pill, .tk-fade, .tk-modal, .tk-bar, .tk-float { animation: none; }
        }
      `}</style>

      {/* Refresh progress bar */}
      {refreshing && (
        <div className="fixed inset-x-0 top-0 z-[70] h-1 overflow-hidden bg-[#0e4a68]/20">
          <div className="tk-bar h-full w-1/3 rounded-full bg-teal-400" />
        </div>
      )}

      {/* Hero header */}
      <header className="relative overflow-hidden bg-[#0e4a68] px-4 pb-28 pt-8 sm:px-6 sm:pt-10 lg:px-8">
        {/* decorative shapes */}
        <div className="tk-float pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/5" />
        <div
          className="tk-float pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-teal-300/10"
          style={{ animationDelay: "-3s" }}
        />
        <div className="pointer-events-none absolute right-1/4 top-6 h-24 w-24 rounded-full border border-white/10" />

        <div className="relative mx-auto max-w-7xl">
          <div className="tk-rise flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white ring-1 ring-white/20 backdrop-blur">
              <Ticket size={26} />
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Comp-Off Tickets
              </h1>

              <p className="mt-1.5 max-w-xl text-sm text-sky-100/80 sm:text-base">
                View employee Comp-Off tickets and extra working time.
              </p>
            </div>
          </div>

          {/* Summary */}
          <div
            className="tk-rise mt-8 inline-flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3.5 ring-1 ring-white/10 backdrop-blur"
            style={{ animationDelay: "80ms" }}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-300/20 text-amber-200">
              <Ticket size={19} />
            </div>
            <div className="pr-3">
              <p className="text-xs text-sky-100/70">Remaining Comp-Off Tickets</p>
              <p className="text-xl font-bold leading-tight text-white">
                {loading ? "–" : summary.tickets}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="relative mx-auto -mt-16 max-w-7xl space-y-6 px-4 pb-12 sm:px-6 lg:px-8">
        {/* Filter card */}
        <section
          className="tk-rise relative z-20 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-xl shadow-slate-900/5 sm:p-5"
          style={{ animationDelay: "140ms" }}
        >
          <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
            <Users size={15} className="text-[#0e4a68]" />
            People
          </label>

          <div ref={peopleRef} className="relative">
            {/* Trigger */}
            <button
              type="button"
              onClick={() => setPeopleOpen((o) => !o)}
              aria-haspopup="listbox"
              aria-expanded={peopleOpen}
              className={`flex w-full items-center justify-between rounded-xl border bg-white px-4 py-3 text-left text-sm font-semibold text-slate-800 outline-none transition ${
                peopleOpen
                  ? "border-[#0e4a68] ring-4 ring-[#0e4a68]/10"
                  : "border-slate-200 hover:border-slate-300 focus-visible:border-[#0e4a68] focus-visible:ring-4 focus-visible:ring-[#0e4a68]/10"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Search size={16} className="shrink-0 text-slate-400" />
                <span
                  className={`truncate ${
                    selectedIds.length === 0 ? "text-slate-500" : ""
                  }`}
                >
                  {triggerLabel}
                </span>
              </span>

              <ChevronDown
                size={18}
                className={`shrink-0 text-slate-400 transition-transform duration-200 ${
                  peopleOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {/* Dropdown */}
            {peopleOpen && (
              <div className="tk-pop absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/15">
                <div className="border-b border-slate-100 p-3">
                  <div className="relative">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />

                    <input
                      ref={peopleSearchRef}
                      type="text"
                      value={peopleSearch}
                      onChange={(e) => setPeopleSearch(e.target.value)}
                      placeholder="Search people"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#0e4a68] focus:bg-white focus:ring-2 focus:ring-[#0e4a68]/10"
                    />

                    {peopleSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setPeopleSearch("");
                          peopleSearchRef.current?.focus();
                        }}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {visiblePeople.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left transition hover:bg-slate-50"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition ${
                        allVisibleSelected || someVisibleSelected
                          ? "border-[#0e4a68] bg-[#0e4a68]"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {allVisibleSelected && (
                        <Check size={13} className="text-white" strokeWidth={3} />
                      )}
                      {someVisibleSelected && (
                        <span className="h-0.5 w-2.5 rounded bg-white" />
                      )}
                    </span>

                    <span className="text-sm font-bold text-slate-800">
                      Select all
                    </span>

                    {peopleSearch && (
                      <span className="text-xs text-slate-400">
                        ({visiblePeople.length} shown)
                      </span>
                    )}
                  </button>
                )}

                <ul
                  role="listbox"
                  aria-multiselectable="true"
                  className="tk-scroll max-h-64 overflow-y-auto py-1"
                >
                  {visiblePeople.length === 0 ? (
                    <li className="px-4 py-8 text-center text-sm text-slate-400">
                      No people found.
                    </li>
                  ) : (
                    visiblePeople.map((person) => {
                      const checked = selectedSet.has(person.id);

                      return (
                        <li
                          key={person.id}
                          role="option"
                          aria-selected={checked}
                        >
                          <button
                            type="button"
                            onClick={() => togglePerson(person.id)}
                            className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 ${
                              checked ? "bg-[#0e4a68]/[0.05]" : ""
                            }`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition ${
                                checked
                                  ? "border-[#0e4a68] bg-[#0e4a68]"
                                  : "border-slate-300 bg-white"
                              }`}
                            >
                              {checked && (
                                <Check
                                  size={13}
                                  className="text-white"
                                  strokeWidth={3}
                                />
                              )}
                            </span>

                            <span className="min-w-0 flex-1 truncate text-sm text-slate-700">
                              {person.name}
                            </span>

                            {person.empId && (
                              <span className="shrink-0 text-xs font-medium text-slate-400">
                                {person.empId}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Selected pills + clear */}
          {selectedIds.length > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {selectedIds.map((id) => {
                const person = peopleById.get(id);
                if (!person) return null;

                return (
                  <span
                    key={id}
                    className="tk-pill inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 py-1.5 pl-3.5 pr-2 text-sm font-semibold text-teal-900"
                  >
                    {person.name}
                    <button
                      type="button"
                      onClick={() => togglePerson(id)}
                      aria-label={`Remove ${person.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded-full text-teal-700 transition hover:bg-teal-200 hover:text-teal-900"
                    >
                      <X size={13} strokeWidth={2.5} />
                    </button>
                  </span>
                );
              })}

              <button
                type="button"
                onClick={clearPeople}
                className="ml-1 rounded-full px-3 py-1.5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                Clear
              </button>
            </div>
          )}
        </section>

        {/* Content */}
        {loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-2xl border border-slate-200/70 bg-white p-5"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-12 w-12 rounded-full bg-slate-200" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-slate-200" />
                    <div className="h-3 w-1/2 rounded bg-slate-100" />
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="h-16 rounded-xl bg-slate-100" />
                  <div className="h-16 rounded-xl bg-slate-100" />
                </div>
                <div className="mt-4 h-10 rounded-xl bg-slate-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="tk-rise rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="font-semibold text-red-700">{error}</p>

            <button
              onClick={() => fetchLedgers()}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 active:scale-95"
            >
              <RefreshCw size={15} />
              Try again
            </button>
          </div>
        ) : filteredLedgers.length === 0 ? (
          <div className="tk-rise rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
              {selectedIds.length > 0 ? (
                <SearchX size={28} className="text-slate-400" />
              ) : (
                <Ticket size={28} className="text-slate-400" />
              )}
            </div>

            <p className="mt-4 font-semibold text-slate-700">
              {selectedIds.length > 0
                ? "No matching employees found."
                : "No Comp-Off ledger records found."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredLedgers.map((ledger, index) => {
              const employee = ledger.employeeId;
              const pendingTickets = Number(
                ledger.compOffTickets?.pending || 0
              );
              const initials = getInitials(employee?.name);

              return (
                <article
                  key={ledger._id}
                  style={{ animationDelay: `${Math.min(index, 9) * 50}ms` }}
                  className="tk-rise group flex flex-col rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-[#0e4a68]/25 hover:shadow-xl hover:shadow-[#0e4a68]/10"
                >
                  {/* Employee Info */}
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0e4a68] text-sm font-bold text-white shadow-md shadow-[#0e4a68]/20 transition duration-300 group-hover:scale-105">
                      {initials || <UserRound size={21} />}
                    </div>

                    <div className="min-w-0">
                      <h2 className="truncate font-bold text-slate-800">
                        {employee?.name || "Employee"}
                      </h2>

                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        <Mail size={13} className="shrink-0" />
                        <span className="truncate">
                          {employee?.email || "Email not available"}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Stats */}
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-amber-50 px-3.5 py-3 ring-1 ring-amber-100">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
                        <Ticket size={13} />
                        Comp-Off Tickets
                      </p>

                      <p className="mt-1 text-2xl font-bold text-amber-800">
                        {pendingTickets}
                      </p>
                    </div>

                    <div className="rounded-xl bg-emerald-50 px-3.5 py-3 ring-1 ring-emerald-100">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <Clock size={13} />
                        Remaining Extra Time
                      </p>

                      <p className="mt-1 text-2xl font-bold text-emerald-800">
                        {formatExtraTime(
                          ledger.compOffTickets?.remainingExtraTime || 0
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="mt-5 flex flex-1 flex-col justify-end gap-2.5 sm:flex-row">
                    {pendingTickets > 0 && (
                      <button
                        type="button"
                        onClick={() => openAddTicketPopup(ledger)}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0e4a68] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0b3a52] active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0e4a68]/40 focus-visible:ring-offset-2"
                      >
                        <PlusCircle size={16} />
                        Add to Balance
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openReports(ledger)}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0e4a68] transition hover:border-[#0e4a68] hover:bg-[#0e4a68]/5 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0e4a68]/40 focus-visible:ring-offset-2"
                    >
                      <Eye size={16} />
                      View Extra Working Reports
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Add to Comp-Off Balance Popup */}
      {addTicketLedger && (
        <div className="tk-fade fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="tk-modal w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0e4a68]/10 text-[#0e4a68]">
                  <PlusCircle size={20} />
                </div>
                <h2 className="text-lg font-bold text-slate-800">
                  Add to Comp-Off Balance
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setAddTicketLedger(null)}
                disabled={addingLedgerId === addTicketLedger._id}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mb-5 space-y-2 rounded-xl bg-slate-50 p-4">
              <p className="flex items-center justify-between text-sm text-slate-500">
                Employee
                <strong className="text-slate-800">
                  {addTicketLedger.employeeId?.name}
                </strong>
              </p>

              <p className="flex items-center justify-between text-sm text-slate-500">
                Available Comp-Off Tickets
                <strong className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                  {addTicketLedger.compOffTickets?.pending || 0}
                </strong>
              </p>
            </div>

            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Select Number of Tickets
            </label>

            <select
              value={selectedTicketCount}
              onChange={(e) =>
                setSelectedTicketCount(Number(e.target.value))
              }
              disabled={addingLedgerId === addTicketLedger._id}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none transition focus:border-[#0e4a68] focus:ring-4 focus:ring-[#0e4a68]/10"
            >
              {Array.from(
                {
                  length: Number(
                    addTicketLedger.compOffTickets?.pending || 0
                  ),
                },
                (_, index) => index + 1
              ).map((number) => (
                <option key={number} value={number}>
                  {number} {number === 1 ? "Ticket" : "Tickets"}
                </option>
              ))}
            </select>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddTicketLedger(null)}
                disabled={addingLedgerId === addTicketLedger._id}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-200 disabled:opacity-60"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleAddToBalance}
                disabled={
                  addingLedgerId === addTicketLedger._id ||
                  selectedTicketCount < 1
                }
                className="inline-flex items-center gap-2 rounded-xl bg-[#0e4a68] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0b3a52] active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {addingLedgerId === addTicketLedger._id ? (
                  <>
                    <RefreshCw size={15} className="animate-spin" />
                    Adding...
                  </>
                ) : (
                  "Confirm"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Extra Working Reports Popup */}
      {selectedLedger && (
        <div
          className="tk-fade fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setSelectedLedger(null)}
        >
          <div
            className="tk-modal tk-scroll max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Popup Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-100 bg-white/95 p-5 backdrop-blur">
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0e4a68] text-sm font-bold text-white">
                  {getInitials(selectedLedger.employeeId?.name) || (
                    <UserRound size={20} />
                  )}
                </div>

                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-slate-800">
                    Extra Working Reports
                  </h2>

                  <p className="mt-0.5 truncate text-sm text-slate-500">
                    {selectedLedger.employeeId?.name || "Employee"} ·{" "}
                    {selectedLedger.employeeId?.email || ""}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedLedger(null)}
                className="shrink-0 rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {/* Date Range */}
              <div className="grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <CalendarDays size={16} className="text-[#0e4a68]" />
                    Start Date
                  </label>

                  <input
                    type="date"
                    value={startDate}
                    max={endDate || undefined}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-[#0e4a68] focus:ring-4 focus:ring-[#0e4a68]/10"
                  />
                </div>

                <div>
                  <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <CalendarDays size={16} className="text-[#0e4a68]" />
                    End Date
                  </label>

                  <input
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-[#0e4a68] focus:ring-4 focus:ring-[#0e4a68]/10"
                  />
                </div>
              </div>

              {/* Report Table */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-700">
                    Date-wise Extra Working Time
                  </h3>

                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      Total {formatExtraTime(reportTotalMinutes)}
                    </span>

                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                      {reportDates.length} days
                    </span>
                  </div>
                </div>

                {reportDates.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-10 text-center text-sm text-slate-500">
                    <CalendarDays
                      size={28}
                      className="mx-auto mb-3 text-slate-300"
                    />
                    No extra working time found for the selected date range.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-100">
                    <table className="w-full min-w-[350px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Date</th>
                          <th className="px-4 py-3 font-semibold">
                            Extra Time
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {reportDates.map((item, index) => (
                          <tr
                            key={`${item.date}-${index}`}
                            className="transition hover:bg-slate-50"
                          >
                            <td className="px-4 py-3 font-medium text-slate-700">
                              {formatDate(item.date)}
                            </td>

                            <td className="px-4 py-3">
                              <span className="rounded-md bg-[#0e4a68]/10 px-2.5 py-1 font-semibold text-[#0e4a68]">
                                {formatExtraTime(item.extraMinutes)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={() => setSelectedLedger(null)}
                className="rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Tickets;