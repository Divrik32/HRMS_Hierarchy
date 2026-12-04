import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  RefreshCw,
  UserRound,
  Clock3,
  CheckCircle2,
  XCircle,
  FileText,
  Image as ImageIcon,
  LockKeyhole,
  Trash2,
  Upload,
} from "lucide-react";
import api from "../../api/axios";

const STATUS_STYLES = {
  Pending: "bg-amber-100 text-amber-700",
  Processing: "bg-blue-100 text-blue-700",
  Approved: "bg-[#DDF0E4] text-[#2F7D4F]",
  Rejected: "bg-[#F6DEDC] text-[#B0413E]",
};

const REQUEST_LABELS = {
  PROFILE_DETAILS: "Profile Details",
  PROFILE_PICTURE: "Profile Picture",
  DOCUMENT: "Document",
  PASSWORD: "Password",
};

const ACTION_LABELS = {
  UPDATE: "Update",
  REMOVE: "Remove",
  ADD: "Upload",
  UPLOAD: "Upload",
  DELETE: "Delete",
  CHANGE: "Change",
};

const initialsOf = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const formatDate = (date) => {
  if (!date) return "—";

  return new Date(date).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getEmployee = (request) => {
  return request.employeeId || request.employee || {};
};

const getRequestTitle = (request) => {
  const type = REQUEST_LABELS[request.requestType] || request.requestType;
  const action = ACTION_LABELS[request.action] || request.action;

  return `${type} ${action || "Request"}`;
};

const getRequestDetails = (request) => {
  const oldData = request.oldData || {};
  const newData = request.newData || {};

  if (request.requestType === "PROFILE_DETAILS") {
    const changedFields = Object.keys(newData);

    if (!changedFields.length) {
      return "Employee submitted a profile details change request.";
    }

    return `Employee requested changes to: ${changedFields
      .map((field) => {
        const labels = {
          name: "Full Name",
          email: "Email",
          phone: "Phone",
          gender: "Gender",
          presentAddress: "Present Address",
        };

        return labels[field] || field;
      })
      .join(", ")}`;
  }

  if (request.requestType === "PROFILE_PICTURE") {
    return request.action === "REMOVE"
      ? "Employee requested to remove the profile picture."
      : "Employee requested to update the profile picture.";
  }

  if (request.requestType === "PASSWORD") {
    return "Employee requested a password change. The new password will be applied after approval.";
  }

  if (request.requestType === "DOCUMENT") {
    const documentName =
      newData.documentName ||
      oldData.documentName ||
      newData.originalName ||
      oldData.originalName ||
      "Employee document";

    if (request.action === "DELETE") {
      return `Employee requested to delete: ${documentName}`;
    }

    if (request.action === "ADD" || request.action === "UPLOAD") {
      return `Employee requested to upload: ${documentName}`;
    }

    return `Employee requested a document change: ${documentName}`;
  }

  return "Employee submitted a profile change request.";
};

const RequestIcon = ({ requestType }) => {
  if (requestType === "PROFILE_PICTURE") {
    return <ImageIcon size={19} />;
  }

  if (requestType === "PASSWORD") {
    return <LockKeyhole size={19} />;
  }

  return <FileText size={19} />;
};

const ProfileDetailsPreview = ({ request }) => {
  if (request.requestType !== "PROFILE_DETAILS") {
    return null;
  }

  const oldData = request.oldData || {};
  const newData = request.newData || {};

  const fieldLabels = {
    name: "Full Name",
    email: "Email",
    phone: "Phone",
    gender: "Gender",
    presentAddress: "Present Address",
  };

  const changedFields = Object.keys(newData);

  if (!changedFields.length) {
    return null;
  }

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
      <div className="grid grid-cols-2 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600">
        <span>Current Details</span>
        <span>Requested Details</span>
      </div>

      <div className="divide-y divide-slate-100">
        {changedFields.map((field) => (
          <div
            key={field}
            className="grid grid-cols-2 gap-3 px-3 py-3"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">
                {fieldLabels[field] || field}
              </p>

              <p className="mt-1 break-words text-sm text-slate-700">
                {oldData[field] || "—"}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-700">
                {fieldLabels[field] || field}
              </p>

              <p className="mt-1 break-words text-sm font-semibold text-emerald-800">
                {newData[field] || "—"}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
const ProfileFilePreview = ({ request }) => {
  const oldData = request.oldData || {};
  const newData = request.newData || {};

  const serverUrl = api.defaults.baseURL?.replace(/\/api\/?$/, "");
const getFileUrl = (file) => {
  if (!file) return "";

  const filePath =
    typeof file === "string"
      ? file
      : file.filePath || file.path || file.url;

  if (!filePath) return "";

  if (filePath.startsWith("http")) {
    return filePath;
  }

  const serverUrl = api.defaults.baseURL?.replace(/\/api\/?$/, "");

  // Pending profile-change files are stored
  // inside uploads/profile-change-requests/EMPLOYEE_ID/
  if (!filePath.includes("/")) {
    return `${serverUrl}/uploads/profile-change-requests/${request.employeeId?._id || request.employeeId}/${filePath}`;
  }

  return `${serverUrl}/uploads/${filePath.replace(/^\/?uploads\//, "")}`;
};
  // PROFILE PICTURE PREVIEW
  if (request.requestType === "PROFILE_PICTURE") {
    if (request.action === "REMOVE") {
      return (
        <p className="mt-2 text-xs text-slate-500">
          Employee requested to remove the profile picture.
        </p>
      );
    }

    const imageUrl = getFileUrl(newData);

    return (
      <div className="mt-3">
        {imageUrl ? (
          <a href={imageUrl} target="_blank" rel="noopener noreferrer">
            <img
              src={imageUrl}
              alt="Requested profile picture"
              className="h-32 w-32 rounded-xl border border-slate-200 object-cover"
            />
          </a>
        ) : (
          <p className="text-xs text-amber-600">
            Profile picture file information is unavailable.
          </p>
        )}
      </div>
    );
  }

  // DOCUMENT PREVIEW
  if (request.requestType === "DOCUMENT") {
    if (request.action === "DELETE") {
      return null;
    }

    const file = newData;
    const fileUrl = getFileUrl(file);

    const fileName =
      file.originalName ||
      file.fileName ||
      file.documentName ||
      oldData.originalName ||
      "Employee document";

    const isImage =
      /\.(jpg|jpeg|png|webp|gif|bmp|tiff?)$/i.test(fileName) ||
      file.mimeType?.startsWith("image/") ||
      file.mimetype?.startsWith("image/");

    const isPdf =
      /\.pdf$/i.test(fileName) ||
      file.mimeType === "application/pdf" ||
      file.mimetype === "application/pdf";

    return (
      <div className="mt-3 max-w-md rounded-xl border border-slate-200 p-3">
        <p className="mb-2 text-sm font-semibold text-slate-700">
          {file.documentName || "Document Preview"}
        </p>

        {fileUrl && isImage && (
          <a href={fileUrl} target="_blank" rel="noopener noreferrer">
            <img
              src={fileUrl}
              alt={fileName}
              className="max-h-64 w-full rounded-lg bg-slate-50 object-contain"
            />
          </a>
        )}

        {fileUrl && isPdf && (
          <iframe
            src={fileUrl}
            title={fileName}
            className="h-64 w-full rounded-lg border border-slate-200"
          />
        )}

        {fileUrl && !isImage && !isPdf && (
          <p className="text-xs text-slate-500">
            Preview is not available for this file type.
          </p>
        )}

        {!fileUrl && (
          <p className="text-xs text-amber-600">
            Document file path is unavailable in this request.
          </p>
        )}

        {fileUrl && (
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-800"
          >
            <Upload size={15} />
            Open Document
          </a>
        )}

        <p className="mt-2 truncate text-xs text-slate-500">
          {fileName}
        </p>
      </div>
    );
  }

  return null;
};

const StatusPill = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
      STATUS_STYLES[status] || "bg-slate-100 text-slate-600"
    }`}
  >
    {status || "Pending"}
  </span>
);

const PageHeader = ({ title, subtitle }) => (
  <header className="rounded-3xl bg-[#2B7899] px-[26px] py-[22px] text-white">
    <h1 className="text-[27px] font-bold leading-tight tracking-tight">
      {title}
    </h1>

    <p className="mt-0.5 text-[15px] text-[#EAF6FB]">{subtitle}</p>
  </header>
);

const UpdateProfileRequestForHR = () => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);

    try {
      const response = await api.get(
        "/employees/profile-change-requests/hr",
        { withCredentials: true }
      );

      const data = response.data;

      const requestList = Array.isArray(data)
        ? data
        : data.requests ||
          data.profileChangeRequests ||
          data.data ||
          [];

      setRequests(Array.isArray(requestList) ? requestList : []);
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          "Failed to load employee profile requests."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const waitingCount = requests.filter(
    (request) =>
      request.status === "Pending" ||
      request.status === "Processing"
  ).length;

  const approvedCount = requests.filter(
    (request) => request.status === "Approved"
  ).length;

  const rejectedCount = requests.filter(
    (request) => request.status === "Rejected"
  ).length;

  const changeStatus = async (request, newStatus) => {
    if (processingId) return;

    let rejectionReason = "";

    if (newStatus === "Rejected") {
      rejectionReason =
        window.prompt("Enter rejection reason (optional):") || "";
    }

    const actionText =
      newStatus === "Approved" ? "approve" : "reject";

    const confirmed = window.confirm(
      `Are you sure you want to ${actionText} this request?`
    );

    if (!confirmed) return;

    setProcessingId(request._id);

    const toastId = toast.loading(
      `${newStatus === "Approved" ? "Approving" : "Rejecting"} request...`
    );

    try {
      const endpoint =
        newStatus === "Approved"
          ? `/employees/profile-change-requests/${request._id}/approve`
          : `/employees/profile-change-requests/${request._id}/reject`;

      const config = { withCredentials: true };

      if (newStatus === "Approved") {
        await api.patch(endpoint, {}, config);
      } else {
        await api.patch(
          endpoint,
          { rejectionReason },
          config
        );
      }

      toast.update(toastId, {
        render:
          newStatus === "Approved"
            ? "Request approved successfully."
            : "Request rejected successfully.",
        type: "success",
        isLoading: false,
        autoClose: 3000,
      });

      await fetchRequests();
    } catch (err) {
      toast.update(toastId, {
        render:
          err.response?.data?.message ||
          `Failed to ${actionText} request.`,
        type: "error",
        isLoading: false,
        autoClose: 4000,
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="min-w-0 space-y-[18px]">
      <PageHeader
        title="Update Requests"
        subtitle="Review and approve employee profile, document and password change requests."
      />

      {/* SUMMARY */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">
              Waiting
            </p>
            <Clock3 size={20} className="text-amber-500" />
          </div>

          <p className="mt-2 text-2xl font-bold text-slate-900">
            {waitingCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">
              Approved
            </p>
            <CheckCircle2 size={20} className="text-emerald-600" />
          </div>

          <p className="mt-2 text-2xl font-bold text-slate-900">
            {approvedCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">
              Rejected
            </p>
            <XCircle size={20} className="text-red-500" />
          </div>

          <p className="mt-2 text-2xl font-bold text-slate-900">
            {rejectedCount}
          </p>
        </div>
      </div>

      {/* REQUEST LIST */}
      <div className="rounded-[22px] border border-slate-200 bg-white p-5 md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold text-[#12263A]">
              Employee Requests
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {requests.length} total request(s)
            </p>
          </div>

          <button
            type="button"
            onClick={fetchRequests}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              size={16}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Loading employee requests...
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-xl bg-slate-50 px-4 py-12 text-center">
            <FileText
              size={34}
              className="mx-auto mb-3 text-slate-400"
            />

            <p className="font-semibold text-slate-700">
              No profile change requests found.
            </p>

            <p className="mt-1 text-sm text-slate-500">
              Employee requests will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {requests.map((request) => {
              const employee = getEmployee(request);

              const employeeName =
                employee.name || "Employee";

              const isPending =
                request.status === "Pending";

              const isProcessing =
                request.status === "Processing";

              const isBusy =
                processingId === request._id;

              return (
                <div
                  key={request._id}
                  className="flex flex-col gap-4 py-5 first:pt-1 last:pb-1 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E7E4FE] text-xs font-bold text-[#4F3AF0]">
                      {initialsOf(employeeName) || (
                        <UserRound size={18} />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[#12263A]">
                          {employeeName}
                        </p>

                        {employee.empId && (
                          <span className="text-xs text-slate-400">
                            ({employee.empId})
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-indigo-700">
                        <RequestIcon requestType={request.requestType} />
                        {getRequestTitle(request)}
                      </div>

                      <p className="mt-1 text-sm leading-relaxed text-[#5F7184]">
                        {getRequestDetails(request)}
                      </p>
                      <ProfileDetailsPreview request={request} />
                      <ProfileFilePreview request={request} />
                      {employee.email && (
                        <p className="mt-1 text-xs text-slate-500">
                          {employee.email}
                        </p>
                      )}

                      <p className="mt-1 text-xs text-slate-500">
                        Raised: {formatDate(request.createdAt)}
                      </p>

                      {request.rejectionReason && (
                        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                          Rejection reason: {request.rejectionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                    {isPending ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            changeStatus(request, "Approved")
                          }
                          disabled={Boolean(processingId)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#4F3AF0] bg-[#4F3AF0] px-3.5 py-2 text-[13px] font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <CheckCircle2 size={15} />
                          {isBusy ? "Please wait..." : "Approve"}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            changeStatus(request, "Rejected")
                          }
                          disabled={Boolean(processingId)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-bold text-[#12263A] transition hover:border-red-300 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <XCircle size={15} />
                          Reject
                        </button>
                      </>
                    ) : (
                      <StatusPill status={request.status} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default UpdateProfileRequestForHR;