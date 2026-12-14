import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

/**
 * People multi-select (dropdown + search + Select all + removable pills).
 *
 * people      : [{ id, name, empId }]
 * selectedIds : string[]   (empty array = nobody picked = show everyone)
 * onChange    : (ids: string[]) => void
 */
const PeopleMultiSelect = ({
  people = [],
  selectedIds = [],
  onChange,
  label = "People",
  inputId = "people-multi-select",
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef(null);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return undefined;

    const handleClick = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""))
      ),
    [people]
  );

  const filteredPeople = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return sortedPeople;

    return sortedPeople.filter((person) =>
      `${person.name || ""} ${person.empId || ""}`.toLowerCase().includes(text)
    );
  }, [sortedPeople, query]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedPeople = useMemo(
    () => sortedPeople.filter((person) => selectedSet.has(person.id)),
    [sortedPeople, selectedSet]
  );

  const allFilteredSelected =
    filteredPeople.length > 0 &&
    filteredPeople.every((person) => selectedSet.has(person.id));

  const togglePerson = (id) => {
    onChange(
      selectedSet.has(id)
        ? selectedIds.filter((item) => item !== id)
        : [...selectedIds, id]
    );
  };

  const toggleAll = () => {
    const filteredIds = filteredPeople.map((person) => person.id);

    if (allFilteredSelected) {
      const remove = new Set(filteredIds);
      onChange(selectedIds.filter((id) => !remove.has(id)));
    } else {
      onChange([...new Set([...selectedIds, ...filteredIds])]);
    }
  };

  const summary =
    selectedPeople.length === 0
      ? "All people"
      : `${selectedPeople.length} ${
          selectedPeople.length === 1 ? "person" : "people"
        } selected`;

  return (
    <div ref={wrapRef} className="relative">
      <label
        htmlFor={inputId}
        className="mb-1.5 block text-xs font-semibold text-slate-600"
      >
        {label}
      </label>

      <button
        id={inputId}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
      >
        <span>{summary}</span>
        <ChevronDown
          size={17}
          className={`text-slate-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          {/* Search */}
          <div className="p-3">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search people"
                autoFocus
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          {/* Select all */}
          <label className="flex cursor-pointer items-center gap-3 border-y border-slate-100 px-4 py-2.5 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleAll}
              disabled={filteredPeople.length === 0}
              className="h-4 w-4 cursor-pointer accent-[#2d7a9c]"
            />
            <span className="text-sm font-bold text-slate-800">Select all</span>
          </label>

          {/* List */}
          <ul role="listbox" aria-multiselectable="true" className="max-h-64 overflow-y-auto">
            {filteredPeople.length === 0 ? (
              <li className="px-4 py-6 text-center text-sm text-slate-400">
                No people found.
              </li>
            ) : (
              filteredPeople.map((person) => {
                const checked = selectedSet.has(person.id);

                return (
                  <li key={person.id}>
                    <label
                      className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-slate-50 ${
                        checked ? "bg-slate-50" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePerson(person.id)}
                        className="h-4 w-4 shrink-0 cursor-pointer accent-[#2d7a9c]"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-800">
                        {person.name || "Unknown employee"}
                      </span>
                      <span className="shrink-0 text-xs text-slate-400">
                        {person.empId || ""}
                      </span>
                    </label>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {/* Selected pills */}
      {selectedPeople.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {selectedPeople.map((person) => (
            <span
              key={person.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-50 py-1 pl-3 pr-2 text-sm font-medium text-slate-800"
            >
              {person.name}
              <button
                type="button"
                onClick={() => togglePerson(person.id)}
                title={`Remove ${person.name}`}
                aria-label={`Remove ${person.name}`}
                className="rounded-full p-0.5 text-slate-500 transition hover:bg-cyan-100 hover:text-slate-800"
              >
                <X size={14} />
              </button>
            </span>
          ))}

          <button
            type="button"
            onClick={() => onChange([])}
            className="rounded-full px-2 py-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
};

export default PeopleMultiSelect;