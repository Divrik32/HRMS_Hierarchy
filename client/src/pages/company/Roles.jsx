import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import Tree from "react-d3-tree";
import {
  Network,
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  LoaderCircle,
  AlertCircle,
  CheckCircle2,
  Users,
  GitBranch,
  ChevronRight,
  Building2,
} from "lucide-react";

import api from "../../api/axios";
import { toast } from "react-toastify";

const emptyForm = {
  roleName: "",
  parentRoleId: "",
};

const Roles = () => {
  const { companyId } = useParams();

  const [roles, setRoles] = useState([]);
  
  const [rootRoles, setRootRoles] = useState([]);
  const [selectedRole, setSelectedRole] = useState(null);
  const [selectedChildren, setSelectedChildren] = useState([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState("");
  const [parentFilter, setParentFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const handleArrowKeyNavigation = (e) => {
  const supportedKeys = [
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
  ];

  if (!supportedKeys.includes(e.key)) return;

  const current = e.target;

  if (
    !current.matches(
      'input:not([type="hidden"]), select, textarea'
    )
  ) {
    return;
  }

  // Input-এর ভিতরে cursor selection থাকলে arrow key স্বাভাবিক কাজ করবে।
  if (
    current.tagName === "INPUT" &&
    current.type !== "file" &&
    current.type !== "checkbox" &&
    current.type !== "radio" &&
    current.type !== "button" &&
    current.type !== "submit"
  ) {
    const start = current.selectionStart;
    const end = current.selectionEnd;
    const valueLength = current.value.length;

    if (
      (e.key === "ArrowLeft" &&
        start !== null &&
        (start !== end || start > 0)) ||
      (e.key === "ArrowRight" &&
        end !== null &&
        (start !== end || end < valueLength))
    ) {
      return;
    }
  }

  const container = current.closest("form");
  if (!container) return;

  const fields = Array.from(
    container.querySelectorAll(
      'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])'
    )
  ).filter(
    (field) =>
      field.tabIndex !== -1 &&
      field.getAttribute("aria-hidden") !== "true"
  );

  const currentIndex = fields.indexOf(current);
  if (currentIndex === -1) return;

  let nextIndex = currentIndex;

  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    nextIndex++;
  } else {
    nextIndex--;
  }

  if (nextIndex < 0 || nextIndex >= fields.length) return;

  e.preventDefault();
  fields[nextIndex].focus();
};
  const [deletingId, setDeletingId] = useState(null);

const [treeTranslate, setTreeTranslate] = useState({
  x: 400,
  y: 80,
});

const [treeZoom, setTreeZoom] = useState(1);
const [hoveredRoleId, setHoveredRoleId] = useState(null);
const [employeesByRole, setEmployeesByRole] = useState({});
const [employeeLoadingRoleId, setEmployeeLoadingRoleId] = useState(null);

const employeeCacheRef = useRef({});
const employeeRequestsRef = useRef({});

// Fetch employees when hovering over a role node.
const handleRoleMouseEnter = async (roleId) => {
  if (!roleId || roleId === "virtual-root") return;

  setHoveredRoleId(roleId);

  // Already fetched — use cached employees.
  if (Object.prototype.hasOwnProperty.call(employeeCacheRef.current, roleId)) {
    return;
  }

  // Prevent duplicate API requests for the same role.
  if (employeeRequestsRef.current[roleId]) {
    return employeeRequestsRef.current[roleId];
  }

  setEmployeeLoadingRoleId(roleId);

  const request = api
    .get(`/roles/${roleId}/employees`)
    .then((response) => {
      if (!response.data.success) {
        throw new Error(
          response.data.message || "Failed to load employees."
        );
      }

      const employees = response.data.employees || [];

      employeeCacheRef.current[roleId] = employees;

      setEmployeesByRole((previous) => ({
        ...previous,
        [roleId]: employees,
      }));
    })
    .catch((err) => {
      console.error(
        "Load Role Employees Error:",
        err.response?.data || err.message
      );

      toast.error(
        err.response?.data?.message ||
          err.message ||
          "Failed to load employees."
      );
    })
    .finally(() => {
      delete employeeRequestsRef.current[roleId];

      setEmployeeLoadingRoleId((current) =>
        current === roleId ? null : current
      );
    });

  employeeRequestsRef.current[roleId] = request;

  return request;
};

  // Get ID from populated or unpopulated parentRoleId.
  const getParentId = (role) => {
    if (!role?.parentRoleId) return null;

    return typeof role.parentRoleId === "object"
      ? role.parentRoleId._id
      : role.parentRoleId;
  };

  // Load roles and root roles for this company.
  const loadRoles = useCallback(async () => {
    if (!companyId) {
      toast.error("Company ID is missing from the URL.");
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const [allResponse, rootResponse] = await Promise.all([
        api.get(`/roles/company/${companyId}`),
        api.get(`/roles/company/${companyId}/root`),
      ]);

      if (!allResponse.data.success) {
        throw new Error(
          allResponse.data.message || "Failed to load roles."
        );
      }

      if (!rootResponse.data.success) {
        throw new Error(
          rootResponse.data.message || "Failed to load root roles."
        );
      }

      const rolesWithEmployeeCounts = await Promise.all(
  (allResponse.data.roles || []).map(async (role) => {
    try {
      const employeeResponse = await api.get(
        `/roles/${role._id}/employees`
      );

      return {
        ...role,
        employeeCount: employeeResponse.data.count ?? 0,
      };
    } catch (error) {
      console.error(
        `Failed to load employee count for ${role.roleName}:`,
        error.response?.data || error.message
      );

      return {
        ...role,
        employeeCount: null,
      };
    }
  })
);

setRoles(rolesWithEmployeeCounts);
setRootRoles(rootResponse.data.roles || []);
    } catch (err) {
      console.error(
        "Load Roles Error:",
        err.response?.data || err.message
      );

      toast.error(
        err.response?.data?.message ||
          err.message ||
          "Failed to load roles."
      );
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  // Create a hierarchy tree from the flat roles array.
  const treeData = useMemo(() => {
    const nodeMap = new Map();

    roles.forEach((role) => {
      nodeMap.set(String(role._id), {
        name: role.roleName,
        roleId: String(role._id),
        attributes: {
          id: String(role._id),
        },
        children: [],
      });
    });

    const roots = [];

    roles.forEach((role) => {
      const node = nodeMap.get(String(role._id));
      const parentId = getParentId(role);

      if (parentId && nodeMap.has(String(parentId))) {
        nodeMap.get(String(parentId)).children.push(node);
      } else {
        roots.push(node);
      }
    });

    // A virtual root allows multiple top-level roles.
    return {
      name: "Role Hierarchy",
      roleId: "virtual-root",
      children: roots,
    };
  }, [roles]);

  // Flatten descendants to prevent selecting a child as its ancestor's parent.
  const getDescendantIds = useCallback(
    (roleId) => {
      const descendants = new Set();
      const stack = [String(roleId)];

      while (stack.length) {
        const currentId = stack.pop();

        roles.forEach((role) => {
          if (String(getParentId(role)) === currentId) {
            const childId = String(role._id);

            if (!descendants.has(childId)) {
              descendants.add(childId);
              stack.push(childId);
            }
          }
        });
      }

      return descendants;
    },
    [roles]
  );

  const filteredRoles = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    return roles.filter((role) => {
      const matchesSearch = role.roleName
        ?.toLowerCase()
        .includes(searchText);

      const matchesParent =
        parentFilter === "all" ||
        (parentFilter === "root" && !getParentId(role)) ||
        String(getParentId(role)) === parentFilter;

      return matchesSearch && matchesParent;
    });
  }, [roles, search, parentFilter]);

  const getRoleName = (roleId) => {
    if (!roleId) return "Top-level role";

    const role = roles.find(
      (item) => String(item._id) === String(roleId)
    );

    return role?.roleName || "Unknown role";
  };

  // Fetch details and child roles when a tree node is selected.
  const handleSelectRole = async (roleId) => {
    if (!roleId || roleId === "virtual-root") {
      setSelectedRole(null);
      setSelectedChildren([]);
      return;
    }

    const role = roles.find(
      (item) => String(item._id) === String(roleId)
    );

    setSelectedRole(role || null);
    setSelectedChildren([]);

    try {
      const [roleResponse, childrenResponse] = await Promise.all([
        api.get(`/roles/${roleId}`),
        api.get(`/roles/${roleId}/children`),
      ]);

      if (roleResponse.data.success) {
        setSelectedRole(roleResponse.data.role);
      }

      if (childrenResponse.data.success) {
        setSelectedChildren(childrenResponse.data.childRoles || []);
      }
        } catch (err) {
      console.error(
        "Load Role Details Error:",
        err.response?.data || err.message
      );

      toast.error(
        err.response?.data?.message ||
          err.message ||
          "Failed to load role details."
      );

      // The complete role list still provides the basic information.
      setSelectedChildren(
        roles.filter(
          (item) => String(getParentId(item)) === String(roleId)
        )
      );
    }
  };

  const openCreateModal = () => {
    setEditingRole(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEditModal = (role) => {
    setEditingRole(role);

    setForm({
      roleName: role.roleName || "",
      parentRoleId: getParentId(role) || "",
    });

    setModalOpen(true);
  };

  const closeModal = () => {
    if (submitting) return;

    setModalOpen(false);
    setEditingRole(null);
    setForm(emptyForm);
  };

  const handleFormChange = (e) => {
    const { name, value } = e.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Create or update a role.
  const handleSubmit = async (e) => {
    e.preventDefault();

    const roleName = form.roleName.trim();

    if (!roleName) {
      toast.error("Role name is required.");
      return;
    }

    if (!companyId) {
      toast.error("Company ID is missing.");
      return;
    }

    if (editingRole && form.parentRoleId === editingRole._id) {
      toast.error("A role cannot be its own parent.");
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        roleName,
        companyId,
        parentRoleId: form.parentRoleId || null,
      };

      let response;

      if (editingRole) {
        response = await api.put(
          `/roles/${editingRole._id}`,
          {
            roleName,
            parentRoleId: form.parentRoleId || null,
          }
        );
      } else {
        response = await api.post("/roles", payload);
      }

      if (!response.data.success) {
        throw new Error(
          response.data.message || "Failed to save role."
        );
      }

      toast.success(
        editingRole
          ? "Role updated successfully."
          : "Role created successfully."
      );

      setModalOpen(false);
      setEditingRole(null);
      setForm(emptyForm);

      await loadRoles();

      if (editingRole) {
        setSelectedRole(response.data.role);
      }
    } catch (err) {
      console.error(
        "Save Role Error:",
        err.response?.data || err.message
      );

      toast.error(
        err.response?.data?.message ||
          err.message ||
          "Failed to save role."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Delete a role. The backend rejects deletion when child roles exist.
  const handleDelete = async (role) => {
    const confirmed = window.confirm(
      `Delete "${role.roleName}"? A role with child roles cannot be deleted.`
    );

    if (!confirmed) return;

    setDeletingId(role._id);

    try {
      const response = await api.delete(`/roles/${role._id}`);

      if (!response.data.success) {
        throw new Error(
          response.data.message || "Failed to delete role."
        );
      }

      setRoles((previous) =>
        previous.filter((item) => item._id !== role._id)
      );

      if (String(selectedRole?._id) === String(role._id)) {
        setSelectedRole(null);
        setSelectedChildren([]);
      }

      toast.success("Role deleted successfully.");
      await loadRoles();
    } catch (err) {
      console.error(
        "Delete Role Error:",
        err.response?.data || err.message
      );

      toast.error(
        err.response?.data?.message ||
          err.message ||
          "Failed to delete role."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleTreeNodeClick = (nodeDatum) => {
    handleSelectRole(nodeDatum.roleId);
  };

  const activeParentId = form.parentRoleId;

  const excludedParentIds = useMemo(() => {
    if (!editingRole) return new Set();

    const descendants = getDescendantIds(editingRole._id);
    descendants.add(String(editingRole._id));

    return descendants;
  }, [editingRole, getDescendantIds]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1600px] space-y-6">

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-black-500">
              <Building2 size={16} />
              Company Workspace
              <ChevronRight size={15} />
              <span className="text-blue-600">Roles & Permissions</span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-black-900 sm:text-3xl">
              Roles & Hierarchy
            </h1>

            <p className="mt-2 text-sm text-black-500">
              Organize your company roles and visualize reporting relationships.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={loadRoles}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-black-700 shadow-sm hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw
                size={16}
                className={loading ? "animate-spin" : ""}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Plus size={18} />
              Create Role
            </button>
          </div>
        </div>

        {/* Notifications */}
        {/* {error && (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={19} className="mt-0.5 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => toast.error("")}>
              <X size={17} />
            </button>
          </div>
        )} */}

        {/* Statistics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-black-500">Total Roles</p>
                <p className="mt-2 text-3xl font-bold text-black-900">
                  {roles.length}
                </p>
              </div>
              <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
                <Users size={23} />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-black-500">Top-level Roles</p>
                <p className="mt-2 text-3xl font-bold text-black-900">
                  {rootRoles.length}
                </p>
              </div>
              <div className="rounded-xl bg-violet-50 p-3 text-violet-600">
                <Network size={23} />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-black-500">Nested Roles</p>
                <p className="mt-2 text-3xl font-bold text-black-900">
                  {roles.length - rootRoles.length}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600">
                <GitBranch size={23} />
              </div>
            </div>
          </div>
        </div>

        {/* Hierarchy Tree */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-black-900">
                Role Hierarchy Tree
              </h2>
              <p className="mt-1 text-sm text-black-500">
                Select a node to view its parent and child roles.
              </p>
            </div>

            <span className="w-fit rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
              {roles.length} roles in hierarchy
            </span>
          </div>

          {loading ? (
            <div className="flex h-96 items-center justify-center gap-3 text-black-500">
              <LoaderCircle size={25} className="animate-spin text-blue-600" />
              Loading hierarchy...
            </div>
          ) : roles.length === 0 ? (
            <div className="flex min-h-80 flex-col items-center justify-center px-6 text-center">
              <div className="rounded-2xl bg-slate-100 p-4 text-black-400">
                <Network size={34} />
              </div>
              <h3 className="mt-4 font-semibold text-black-800">
                No roles created yet
              </h3>
              <p className="mt-2 max-w-md text-sm text-black-500">
                Create a top-level role first, then add child roles beneath it.
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Plus size={17} />
                Create First Role
              </button>
            </div>
          ) : (
            <div className="relative h-[560px] w-full overflow-hidden bg-slate-50 sm:h-[650px]">
              <div className="absolute left-4 top-4 z-10 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs text-black-500 shadow-sm">
                Scroll to zoom · Drag to move
              </div>

<Tree
  data={treeData}
  translate={treeTranslate}
  zoom={treeZoom}
  scaleExtent={{ min: 0.2, max: 2 }}
  orientation="vertical"
  pathFunc="step"
  collapsible={true}
  zoomable={true}
  draggable={true}
  separation={{ siblings: 1.4, nonSiblings: 1.8 }}
  nodeSize={{ x: 210, y: 105 }}
  onUpdate={(state) => {
    if (state?.translate) {
      setTreeTranslate(state.translate);
    }

    if (typeof state?.zoom === "number") {
      setTreeZoom(state.zoom);
    }
  }}
  onNodeClick={handleTreeNodeClick}
  renderCustomNodeElement={({ nodeDatum }) => {
    const isVirtualRoot = nodeDatum.roleId === "virtual-root";

    const isSelected =
      String(selectedRole?._id) === String(nodeDatum.roleId);

    const childCount = nodeDatum.children?.length || 0;

    const titleColor = isVirtualRoot ? "#ffffff" : "#0f172a";
    const subtitleColor = isVirtualRoot ? "#cbd5e1" : "#64748b";

    return (
      <g
    onMouseEnter={(e) => {
  if (!isVirtualRoot) {
    // Move hovered node to the top rendering layer.
    const nodeElement = e.currentTarget.closest(".rd3t-node");

    if (nodeElement?.parentNode) {
      nodeElement.parentNode.appendChild(nodeElement);
    }

    handleRoleMouseEnter(nodeDatum.roleId);
  }
}}
    onMouseLeave={() => setHoveredRoleId(null)}
    style={{ cursor: isVirtualRoot ? "default" : "pointer" }}
  >
        <rect
          x="-88"
          y="-28"
          width="176"
          height="56"
          rx="12"
          fill={
            isVirtualRoot
              ? "#0f172a"
              : isSelected
                ? "#dbeafe"
                : "#ffffff"
          }
          stroke={
            isVirtualRoot
              ? "#0f172a"
              : isSelected
                ? "#2563eb"
                : "#cbd5e1"
          }
          strokeWidth={isSelected ? 2.5 : 1.5}
        />

        <text
          fontSize="12"
          fontWeight="600"
          textAnchor="middle"
          y="-3"
          style={{
            fill: titleColor,
            stroke: "none",
            strokeWidth: 0,
            fontFamily:
              "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
            textRendering: "optimizeLegibility",
            pointerEvents: "none",
          }}
        >
          {nodeDatum.name.length > 23
            ? `${nodeDatum.name.slice(0, 20)}...`
            : nodeDatum.name}
        </text>

        <text
          fontSize="10"
          fontWeight="400"
          textAnchor="middle"
          y="15"
          style={{
            fill: subtitleColor,
            stroke: "none",
            strokeWidth: 0,
            fontFamily:
              "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
            textRendering: "optimizeLegibility",
            pointerEvents: "none",
          }}
        >
          {isVirtualRoot
            ? `${childCount} top-level roles`
            : `${childCount} direct child${
                childCount === 1 ? "" : "ren"
              }`}
        </text>

        {isSelected && !isVirtualRoot && (
          <circle cx="77" cy="-18" r="5" fill="#2563eb" />
        )}
        {hoveredRoleId === nodeDatum.roleId && !isVirtualRoot && (
  <foreignObject
    x="95"
    y="-45"
    width="230"
    height="190"
    style={{ overflow: "visible" }}
  >
    <div
      xmlns="http://www.w3.org/1999/xhtml"
      style={{
        width: "220px",
        maxHeight: "180px",
        overflowY: "auto",
        background: "#ffffff",
        border: "1px solid #cbd5e1",
        borderRadius: "10px",
        padding: "12px",
        boxShadow: "0 8px 20px rgba(0,0,0,0.15)",
        fontFamily: "Arial, sans-serif",
        color: "#0f172a",
      }}
    >
      <div
        style={{
          fontSize: "12px",
          fontWeight: "700",
          marginBottom: "9px",
          borderBottom: "1px solid #e2e8f0",
          paddingBottom: "7px",
        }}
      >
        {nodeDatum.name} Employees
      </div>

      {employeeLoadingRoleId === nodeDatum.roleId ? (
        <div style={{ fontSize: "11px", color: "#64748b" }}>
          Loading employees...
        </div>
      ) : employeesByRole[nodeDatum.roleId]?.length > 0 ? (
        employeesByRole[nodeDatum.roleId].map((employee) => (
          <div
            key={employee._id}
            style={{
              padding: "7px 0",
              borderBottom: "1px solid #f1f5f9",
            }}
          >
            <div style={{ fontSize: "12px", fontWeight: "600" }}>
              {employee.name}
            </div>

            <div style={{ fontSize: "10px", color: "#64748b" }}>
              ID: {employee.empId}
            </div>

            {employee.email && (
              <div
                style={{
                  fontSize: "10px",
                  color: "#64748b",
                  wordBreak: "break-all",
                }}
              >
                {employee.email}
              </div>
            )}
          </div>
        ))
      ) : (
        <div style={{ fontSize: "11px", color: "#64748b" }}>
          No employees assigned to this role.
        </div>
      )}
    </div>
  </foreignObject>
)}
      </g>
    );
  }}
/>
            </div>
          )}
        </section>

        {/* Selected Role Details */}
        {selectedRole && (
          <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                  Selected Role
                </p>
                <h2 className="mt-1 text-xl font-bold text-black-900">
                  {selectedRole.roleName}
                </h2>
                <p className="mt-2 text-sm text-black-500">
                  Parent: {getRoleName(getParentId(selectedRole))}
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedRole)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-black-700 hover:bg-slate-50"
                >
                  <Pencil size={15} />
                  Edit
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(selectedRole)}
                  disabled={deletingId === selectedRole._id}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  {deletingId === selectedRole._id ? (
                    <LoaderCircle size={15} className="animate-spin" />
                  ) : (
                    <Trash2 size={15} />
                  )}
                  Delete
                </button>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-semibold text-black-800">
                Direct Child Roles ({selectedChildren.length})
              </h3>

              {selectedChildren.length === 0 ? (
                <p className="mt-2 text-sm text-black-500">
                  This role has no direct child roles.
                </p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {selectedChildren.map((child) => (
                    <button
                      type="button"
                      key={child._id}
                      onClick={() => handleSelectRole(child._id)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-black-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <GitBranch
                        size={14}
                        className="mr-2 inline-block"
                      />
                      {child.roleName}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* All Roles Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-bold text-black-900">
                All Roles
              </h2>
              <p className="mt-1 text-sm text-black-500">
                Manage each role and its reporting parent.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative">
                <Search
                  size={17}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-black-400"
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search roles..."
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-56"
                />
              </div>

              <select
                value={parentFilter}
                onChange={(e) => setParentFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              >
                <option value="all">All parent roles</option>
                <option value="root">Top-level only</option>
                {roles.map((role) => (
                  <option key={role._id} value={role._id}>
                    Child of {role.roleName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="flex h-40 items-center justify-center gap-3 text-black-500">
              <LoaderCircle size={23} className="animate-spin" />
              Loading roles...
            </div>
          ) : filteredRoles.length === 0 ? (
            <div className="p-10 text-center text-sm text-black-500">
              No matching roles found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-5 py-4 text-xs font-semibold uppercase tracking-wider text-black-500">
                      Role Name
                    </th>
                    <th className="px-5 py-4 text-xs font-semibold uppercase tracking-wider text-black-500">
                      Parent Role
                    </th>
                    <th className="px-5 py-4 text-xs font-semibold uppercase tracking-wider text-black-500">
                      Total Employees
                    </th>
                    <th className="px-5 py-4 text-xs font-semibold uppercase tracking-wider text-black-500">
                      Created
                    </th>
                    <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-wider text-black-500">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredRoles.map((role) => {
                    const childCount = roles.filter(
                      (item) =>
                        String(getParentId(item)) === String(role._id)
                    ).length;

                    const isSelected =
                      String(selectedRole?._id) === String(role._id);

                    return (
                      <tr
                        key={role._id}
                        className={`transition hover:bg-slate-50 ${
                          isSelected ? "bg-blue-50/60" : ""
                        }`}
                      >
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            onClick={() => handleSelectRole(role._id)}
                            className="flex items-center gap-3 text-left"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                              <Network size={18} />
                            </span>
                            <span>
                              <span className="block font-semibold text-black-800">
                                {role.roleName}
                              </span>
                              <span className="mt-1 block text-xs text-black-400">
                                {isSelected ? "Selected" : "Click to view"}
                              </span>
                            </span>
                          </button>
                        </td>

                        <td className="px-5 py-4 text-sm text-black-600">
                          {getRoleName(getParentId(role))}
                        </td>

                        <td className="px-5 py-4">
  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-black-700">
    <Users size={13} />
    {role.employeeCount ?? "—"}
  </span>
</td>

                        <td className="whitespace-nowrap px-5 py-4 text-sm text-black-500">
                          {role.createdAt
                            ? new Date(role.createdAt).toLocaleDateString(
                                "en-IN",
                                {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                }
                              )
                            : "—"}
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(role)}
                              title="Edit role"
                              className="rounded-lg border border-slate-200 p-2 text-black-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600"
                            >
                              <Pencil size={15} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDelete(role)}
                              disabled={deletingId === role._id}
                              title="Delete role"
                              className="rounded-lg border border-slate-200 p-2 text-red-500 hover:border-red-200 hover:bg-red-50 disabled:opacity-50"
                            >
                              {deletingId === role._id ? (
                                <LoaderCircle
                                  size={15}
                                  className="animate-spin"
                                />
                              ) : (
                                <Trash2 size={15} />
                              )}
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

          <div className="border-t border-slate-200 px-5 py-4 text-xs text-black-500">
            Showing {filteredRoles.length} of {roles.length} roles
          </div>
        </section>
      </div>

      {/* Create / Edit Role Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-black-900">
                  {editingRole ? "Edit Role" : "Create Role"}
                </h2>
                <p className="mt-1 text-sm text-black-500">
                  {editingRole
                    ? "Update the role and its parent."
                    : "Add a role to your company hierarchy."}
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Close modal"
                className="rounded-lg p-2 text-black-400 hover:bg-slate-100 hover:text-black-700 disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} onKeyDown={handleArrowKeyNavigation}>
              <div className="space-y-5 px-6 py-6">

                <div>
                  <label
                    htmlFor="roleName"
                    className="mb-2 block text-sm font-semibold text-black-700"
                  >
                    Role Name <span className="text-red-500">*</span>
                  </label>

                  <input
                    id="roleName"
                    name="roleName"
                    value={form.roleName}
                    onChange={handleFormChange}
                    placeholder="e.g. Department Manager"
                    maxLength={100}
                    required
                    autoFocus
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="parentRoleId"
                    className="mb-2 block text-sm font-semibold text-black-700"
                  >
                    Parent Role
                  </label>

                  <select
                    id="parentRoleId"
                    name="parentRoleId"
                    value={activeParentId}
                    onChange={handleFormChange}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">None — Top-level role</option>

                    {roles
                      .filter(
                        (role) =>
                          !excludedParentIds.has(String(role._id))
                      )
                      .map((role) => (
                        <option key={role._id} value={role._id}>
                          {role.roleName}
                        </option>
                      ))}
                  </select>

                  <p className="mt-2 text-xs leading-5 text-black-500">
                    Select an existing role to place this role beneath it.
                    Leave empty to create a top-level role.
                  </p>
                </div>

                {editingRole && (
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-medium text-black-500">
                      Role ID
                    </p>
                    <p className="mt-1 break-all font-mono text-xs text-black-700">
                      {editingRole._id}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-black-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting && (
                    <LoaderCircle size={17} className="animate-spin" />
                  )}
                  {submitting
                    ? "Saving..."
                    : editingRole
                      ? "Save Changes"
                      : "Create Role"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Roles;
