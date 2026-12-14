import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  UserRound,
  Camera,
  LockKeyhole,
  Eye,
  EyeOff,
  FileText,
  Upload,
  Download,
  Trash2,
  Plus,
  Clock3,
} from "lucide-react";
import { toast } from "react-toastify";
import api from "../../api/axios";
import {
  getEmployeeProfile,
  verifyEmployeeRoute,
} from "./employeeApi";
import ImageCropper from "../../components/common/ImageCropper";

const EmployeeProfile = () => {
  const { employeeId } = useParams();

  const documentInputRef = useRef(null);

  const [employee, setEmployee] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
const [savingProfileDetails, setSavingProfileDetails] = useState(false);

const [profileForm, setProfileForm] = useState({
  name: "",
  email: "",
  phone: "",
  gender: "Other",
  presentAddress: "",
});
  const [cropFile, setCropFile] = useState(null);
  const [profilePic, setProfilePic] = useState(null);
  const [removeProfilePic, setRemoveProfilePic] = useState(false);
  const [preview, setPreview] = useState("");

  const [documents, setDocuments] = useState([]);
  const [documentName, setDocumentName] = useState("");
  const [documentFiles, setDocumentFiles] = useState([]);
  const [documentPreviewUrls, setDocumentPreviewUrls] = useState([]);
  const [uploadingDocuments, setUploadingDocuments] = useState(false);
  const [savingProfilePic, setSavingProfilePic] = useState(false);
  const [deletingDocumentId, setDeletingDocumentId] = useState(null);
  const handleDocumentDownload = async (doc) => {
  try {
    const serverUrl = api.defaults.baseURL?.replace(/\/api\/?$/, "");
    const documentUrl = doc.filePath?.startsWith("http")
      ? doc.filePath
      : `${serverUrl}/uploads/${doc.filePath}`;

    const response = await api.get(documentUrl, {
      responseType: "blob",
    });

    const blobUrl = window.URL.createObjectURL(
      new Blob([response.data])
    );

    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = doc.originalName || doc.filePath || "document";

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.URL.revokeObjectURL(blobUrl);
  } catch (error) {
    console.error("Document download failed:", error);
    alert("Document download failed.");
  }
};
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
  });

  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const fieldClass =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  useEffect(() => {
    let cancelled = false;

    const loadProfile = async () => {
      setLoading(true);

      try {
        const data = await getEmployeeProfile();

        if (!verifyEmployeeRoute(employeeId, data)) {
          throw new Error("You are not authorized to view this profile.");
        }

        if (cancelled) return;

        setEmployee(data);
setDocuments(data.documents || []);

setProfileForm({
  name: data.name ?? "",
  email: data.email ?? "",
  phone: data.phone ?? "",
  gender: data.gender ?? "Other",
  presentAddress: data.presentAddress ?? "",
});
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err.response?.data?.message ||
              err.message ||
              "Failed to load profile."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadProfile();

    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);
  useEffect(() => {
  const urls = documentFiles.map((file) =>
    URL.createObjectURL(file)
  );

  setDocumentPreviewUrls(urls);

  return () => {
    urls.forEach((url) => URL.revokeObjectURL(url));
  };
}, [documentFiles]);

  const serverUrl = api.defaults.baseURL?.replace(/\/api\/?$/, "");

  const imageUrl = preview
    ? preview
    : employee?.profilePic
      ? employee.profilePic.startsWith("http")
        ? employee.profilePic
        : `${serverUrl}/uploads/${employee.profilePic}`
      : "";

      // --------------------------------------------------
// PROFILE DETAILS EDIT / SAVE / DISCARD
// --------------------------------------------------

const handleProfileFieldChange = (field, value) => {
  setProfileForm((previous) => ({
    ...previous,
    [field]: value,
  }));
};

const handleEditProfileDetails = () => {
  setProfileForm({
    name: employee.name ?? "",
    email: employee.email ?? "",
    phone: employee.phone ?? "",
    gender: employee.gender ?? "Other",
    presentAddress: employee.presentAddress ?? "",
  });

  setIsEditingProfile(true);
};

const handleDiscardProfileDetails = () => {
  setProfileForm({
    name: employee.name ?? "",
    email: employee.email ?? "",
    phone: employee.phone ?? "",
    gender: employee.gender ?? "Other",
    presentAddress: employee.presentAddress ?? "",
  });

  setIsEditingProfile(false);
};

const handleSaveProfileDetails = async () => {
  if (savingProfileDetails) return;

  const fields = [
    "name",
    "email",
    "phone",
    "gender",
    "presentAddress",
  ];

  const changedFields = {};

  for (const field of fields) {
    const oldValue = String(employee[field] ?? "").trim();

    const newValue = String(profileForm[field] ?? "").trim();

    if (field === "email") {
      if (newValue.toLowerCase() !== oldValue.toLowerCase()) {
        changedFields[field] = newValue.toLowerCase();
      }
    } else if (newValue !== oldValue) {
      changedFields[field] = newValue;
    }
  }

  if (Object.keys(changedFields).length === 0) {
    toast.info("No profile details changes found.");
    setIsEditingProfile(false);
    return;
  }

  if (
    !profileForm.name.trim() ||
    !profileForm.email.trim() ||
    !profileForm.phone.trim() ||
    !profileForm.presentAddress.trim()
  ) {
    toast.error("Please fill all required profile fields.");
    return;
  }

  if (!["Male", "Female", "Other"].includes(profileForm.gender)) {
    toast.error("Please select a valid gender.");
    return;
  }

  setSavingProfileDetails(true);

  const toastId = toast.loading(
    "Submitting profile details request..."
  );

  try {
    const response = await api.put(
      "/employees/profile/me",
      changedFields,
      { withCredentials: true }
    );

    setIsEditingProfile(false);

    toast.update(toastId, {
      render:
        response.data.message ||
        "Profile details change request submitted for HR approval.",
      type: "success",
      isLoading: false,
      autoClose: 4000,
    });
  } catch (err) {
    toast.update(toastId, {
      render:
        err.response?.data?.message ||
        "Failed to submit profile details request.",
      type: "error",
      isLoading: false,
      autoClose: 4000,
    });
  } finally {
    setSavingProfileDetails(false);
  }
};

  // --------------------------------------------------
  // PROFILE PICTURE
  // --------------------------------------------------

  const handleProfilePic = (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image.");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size must not exceed 5MB.");
      event.target.value = "";
      return;
    }

    setCropFile(file);
    event.target.value = "";
  };

  const handleProfileImageCrop = (croppedFile) => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setProfilePic(croppedFile);
    setPreview(URL.createObjectURL(croppedFile));
    setRemoveProfilePic(false);
    setCropFile(null);
  };

  const handleRemoveProfilePic = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setPreview("");
    setProfilePic(null);
    setRemoveProfilePic(true);
  };

  const handleProfilePicSubmit = async () => {
    if (savingProfilePic) return;

    if (!profilePic && !removeProfilePic) {
      toast.info("Please select or remove a profile picture first.");
      return;
    }

    setSavingProfilePic(true);

    const toastId = toast.loading("Submitting profile picture request...");

    try {
      const formData = new FormData();

      if (profilePic) {
        formData.append("profilePic", profilePic);
        formData.append("profilePicAction", "UPDATE");
      } else if (removeProfilePic) {
        formData.append("profilePicAction", "REMOVE");
      }

      const response = await api.put(
        "/employees/profile/me",
        formData,
        { withCredentials: true }
      );

      setProfilePic(null);
      setRemoveProfilePic(false);

      if (preview) {
        URL.revokeObjectURL(preview);
        setPreview("");
      }

      toast.update(toastId, {
        render:
          response.data.message ||
          "Profile picture change request submitted for HR approval.",
        type: "success",
        isLoading: false,
        autoClose: 4000,
      });
    } catch (err) {
      toast.update(toastId, {
        render:
          err.response?.data?.message ||
          "Failed to submit profile picture request.",
        type: "error",
        isLoading: false,
        autoClose: 4000,
      });
    } finally {
      setSavingProfilePic(false);
    }
  };

  // --------------------------------------------------
  // DOCUMENT UPLOAD REQUEST
  // --------------------------------------------------

  const handleDocumentSelect = (event) => {
    const files = Array.from(event.target.files || []);

    if (!files.length) return;

    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/bmp",
      "image/tiff",
    ];

    const allowedExtensions = [
      "pdf",
      "jpg",
      "jpeg",
      "png",
      "webp",
      "gif",
      "bmp",
      "tif",
      "tiff",
    ];

    const validFiles = files.filter((file) => {
      const extension = file.name.split(".").pop().toLowerCase();

      return (
        allowedTypes.includes(file.type) &&
        allowedExtensions.includes(extension) &&
        file.size <= 5 * 1024 * 1024
      );
    });

    if (validFiles.length !== files.length) {
      toast.error(
        "Only PDF and supported image files up to 5MB are allowed."
      );
    }

    setDocumentFiles((previous) => [...previous, ...validFiles]);

    event.target.value = "";
  };

  const removeSelectedDocument = (index) => {
    setDocumentFiles((previous) =>
      previous.filter((_, i) => i !== index)
    );
  };

  const handleDocumentUpload = async (event) => {
    event.preventDefault();

    if (uploadingDocuments) return;

    if (!documentName.trim()) {
      toast.error("Please enter a document name.");
      return;
    }

    if (!documentFiles.length) {
      toast.error("Please select at least one document.");
      return;
    }

    if (documents.length + documentFiles.length > 20) {
      toast.error("You can upload a maximum of 20 documents.");
      return;
    }

    setUploadingDocuments(true);

    const toastId = toast.loading("Submitting document request...");

    try {
      const formData = new FormData();

      const documentActions = documentFiles.map((file, index) => ({
        action: "ADD",
        fileIndex: index,
        documentName: documentName.trim(),
      }));

      formData.append(
        "documentActions",
        JSON.stringify(documentActions)
      );

      documentFiles.forEach((file) => {
        formData.append("documents", file);
      });

      const response = await api.put(
        "/employees/profile/me",
        formData,
        { withCredentials: true }
      );

      setDocumentName("");
      setDocumentFiles([]);

      toast.update(toastId, {
        render:
          response.data.message ||
          "Document upload request submitted for HR approval.",
        type: "success",
        isLoading: false,
        autoClose: 4000,
      });
    } catch (err) {
      toast.update(toastId, {
        render:
          err.response?.data?.message ||
          "Failed to submit document request.",
        type: "error",
        isLoading: false,
        autoClose: 4000,
      });
    } finally {
      setUploadingDocuments(false);
    }
  };

  // --------------------------------------------------
  // DOCUMENT DELETE REQUEST
  // --------------------------------------------------

  const handleDeleteDocument = async (documentId) => {
    const confirmed = window.confirm(
      "Are you sure you want to send this document deletion request to HR?"
    );

    if (!confirmed || deletingDocumentId) return;

    setDeletingDocumentId(documentId);

    const toastId = toast.loading("Submitting document deletion request...");

    try {
      const response = await api.delete(
        `/employees/profile/me/documents/${documentId}`,
        { withCredentials: true }
      );

      // HR approval না হওয়া পর্যন্ত document list থেকে remove হবে না।
      toast.update(toastId, {
        render:
          response.data.message ||
          "Document deletion request submitted for HR approval.",
        type: "success",
        isLoading: false,
        autoClose: 4000,
      });
    } catch (err) {
      toast.update(toastId, {
        render:
          err.response?.data?.message ||
          "Failed to submit document deletion request.",
        type: "error",
        isLoading: false,
        autoClose: 4000,
      });
    } finally {
      setDeletingDocumentId(null);
    }
  };

  // --------------------------------------------------
  // PASSWORD CHANGE REQUEST
  // --------------------------------------------------

  const handlePasswordChange = async (event) => {
    event.preventDefault();

    if (changingPassword) return;

    if (passwordForm.newPassword.length < 6) {
      toast.error("New password must be at least 6 characters.");
      return;
    }

    if (passwordForm.newPassword !== confirmPassword) {
      toast.error("New password and confirm password do not match.");
      return;
    }

    if (
      passwordForm.currentPassword === passwordForm.newPassword
    ) {
      toast.error("New password must be different from current password.");
      return;
    }

    setChangingPassword(true);

    const toastId = toast.loading("Submitting password change request...");

    try {
      const response = await api.patch(
        `/employees/${employee?._id}/password`,
        passwordForm,
        { withCredentials: true }
      );

      setPasswordForm({
        currentPassword: "",
        newPassword: "",
      });

      setConfirmPassword("");

      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);

      toast.update(toastId, {
        render:
          response.data.message ||
          "Password change request submitted for HR approval.",
        type: "success",
        isLoading: false,
        autoClose: 4000,
      });
    } catch (err) {
      toast.update(toastId, {
        render:
          err.response?.data?.message ||
          "Failed to submit password change request.",
        type: "error",
        isLoading: false,
        autoClose: 4000,
      });
    } finally {
      setChangingPassword(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-slate-500">Loading profile...</div>;
  }

  if (!employee) {
    return <div className="p-6 text-red-500">Profile not found.</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your personal information and submit changes for HR approval.
        </p>
      </div>

      {/* PROFILE INFORMATION */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
        <div className="mb-6 flex flex-wrap items-center gap-4">
          <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-indigo-50 text-indigo-600">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt="Employee profile"
                className="h-full w-full object-cover"
              />
            ) : (
              <UserRound size={34} />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900">
              {employee.name}
            </h2>

            <p className="text-sm text-slate-500">{employee.empId}</p>

            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700">
                <Camera size={16} />
                Change picture

                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleProfilePic}
                />
              </label>

              {(employee.profilePic || preview) && !removeProfilePic && (
                <button
                  type="button"
                  onClick={handleRemoveProfilePic}
                  className="text-sm font-semibold text-red-600 hover:text-red-700"
                >
                  Remove picture
                </button>
              )}
            </div>

            {(profilePic || removeProfilePic) && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-amber-700">
                  <Clock3 size={13} className="mr-1 inline" />
                  Waiting for HR approval
                </span>

                <button
                  type="button"
                  onClick={handleProfilePicSubmit}
                  disabled={savingProfilePic}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingProfilePic ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <label className="text-sm font-medium text-slate-700">
              Employee ID
            </label>
            <input
              value={employee.empId ?? ""}
              disabled
              className={`${fieldClass} bg-slate-50`}
            />
          </div>

<div>
  <label className="text-sm font-medium text-slate-700">
    Email
  </label>

  <input
    type="email"
    value={isEditingProfile ? profileForm.email : employee.email ?? ""}
    onChange={(event) =>
      handleProfileFieldChange("email", event.target.value)
    }
    disabled={!isEditingProfile}
    className={`${fieldClass} ${
      !isEditingProfile ? "bg-slate-50" : ""
    }`}
  />
</div>

<div>
  <label className="text-sm font-medium text-slate-700">
    Full name
  </label>

  <input
    type="text"
    value={isEditingProfile ? profileForm.name : employee.name ?? ""}
    onChange={(event) =>
      handleProfileFieldChange("name", event.target.value)
    }
    disabled={!isEditingProfile}
    className={`${fieldClass} ${
      !isEditingProfile ? "bg-slate-50" : ""
    }`}
  />
</div>
<div>
  <label className="text-sm font-medium text-slate-700">
    Phone
  </label>

  <input
    type="tel"
    value={isEditingProfile ? profileForm.phone : employee.phone ?? ""}
    onChange={(event) =>
      handleProfileFieldChange("phone", event.target.value)
    }
    disabled={!isEditingProfile}
    className={`${fieldClass} ${
      !isEditingProfile ? "bg-slate-50" : ""
    }`}
  />
</div>
<div>
  <label className="text-sm font-medium text-slate-700">
    Gender
  </label>

  {isEditingProfile ? (
    <select
      value={profileForm.gender}
      onChange={(event) =>
        handleProfileFieldChange("gender", event.target.value)
      }
      className={fieldClass}
    >
      <option value="Male">Male</option>
      <option value="Female">Female</option>
      <option value="Other">Other</option>
    </select>
  ) : (
    <input
      value={employee.gender ?? "Other"}
      disabled
      className={`${fieldClass} bg-slate-50`}
    />
  )}
</div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Department
            </label>
            <input
              value={employee.departmentId?.departmentName ?? "Not assigned"}
              disabled
              className={`${fieldClass} bg-slate-50`}
            />
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Role
            </label>
            <input
              value={employee.roleId?.roleName ?? "Not assigned"}
              disabled
              className={`${fieldClass} bg-slate-50`}
            />
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Company
            </label>
            <input
              value={employee.companyId?.companyName ?? "Not assigned"}
              disabled
              className={`${fieldClass} bg-slate-50`}
            />
          </div>
<div className="md:col-span-2">
  <label className="text-sm font-medium text-slate-700">
    Present address
  </label>

  <textarea
    value={
      isEditingProfile
        ? profileForm.presentAddress
        : employee.presentAddress ?? ""
    }
    rows={3}
    onChange={(event) =>
      handleProfileFieldChange(
        "presentAddress",
        event.target.value
      )
    }
    disabled={!isEditingProfile}
    className={`${fieldClass} ${
      !isEditingProfile ? "bg-slate-50" : ""
    }`}
  />
</div>
        </div>
        {/* PROFILE DETAILS ACTIONS */}
<div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5">
  {!isEditingProfile ? (
    <button
      type="button"
      onClick={handleEditProfileDetails}
      className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
    >
      Edit Profile Details
    </button>
  ) : (
    <>
      <button
        type="button"
        onClick={handleDiscardProfileDetails}
        disabled={savingProfileDetails}
        className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
      >
        Discard Changes
      </button>

      <button
        type="button"
        onClick={handleSaveProfileDetails}
        disabled={savingProfileDetails}
        className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {savingProfileDetails
          ? "Submitting..."
          : "Save Changes"}
      </button>
    </>
  )}
</div>
      </section>

      {/* EMPLOYEE DOCUMENTS */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-slate-900">
            Employee Documents
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Upload or request deletion of your documents. HR approval is required.
          </p>
        </div>

        <form onSubmit={handleDocumentUpload} className="space-y-4">
          <div>
            <label className="text-sm font-medium text-slate-700">
              Document Name
            </label>

            <input
              type="text"
              value={documentName}
              onChange={(event) => setDocumentName(event.target.value)}
              placeholder="e.g. Aadhaar Card, PAN Card, Passport"
              className={fieldClass}
            />
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Select Documents
            </label>

            <input
              ref={documentInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.bmp,.tif,.tiff"
              multiple
              onChange={handleDocumentSelect}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => documentInputRef.current?.click()}
              className="mt-1 flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 p-6 text-slate-600 transition hover:border-indigo-400 hover:bg-indigo-50"
            >
              <Upload size={25} className="mb-2 text-indigo-600" />

              <span className="text-sm font-semibold">
                Click to select documents
              </span>

              <span className="mt-1 text-xs text-slate-500">
                PDF and Images · Maximum 5MB per file
              </span>
            </button>
          </div>

          {documentFiles.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                Selected Files ({documentFiles.length})
              </p>
{documentFiles.map((file, index) => (
  <div
    key={`${file.name}-${index}`}
    className="rounded-lg border border-slate-200 p-3"
  >
    {/* DOCUMENT PREVIEW */}
    <div className="mb-3 overflow-hidden rounded-lg bg-slate-50">
      {file.type.startsWith("image/") ? (
        <img
          src={documentPreviewUrls[index]}
          alt={file.name}
          className="mx-auto max-h-64 w-full object-contain"
        />
      ) : file.type === "application/pdf" ? (
        <iframe
          src={documentPreviewUrls[index]}
          title={file.name}
          className="h-64 w-full"
        />
      ) : (
        <div className="flex h-32 items-center justify-center text-slate-500">
          <FileText size={35} />
        </div>
      )}
    </div>

    {/* FILE INFORMATION */}
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <FileText
          size={19}
          className="shrink-0 text-indigo-600"
        />

        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-700">
            {file.name}
          </p>

          <p className="text-xs text-slate-500">
            {(file.size / 1024).toFixed(1)} KB
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => removeSelectedDocument(index)}
        className="shrink-0 text-red-500 hover:text-red-700"
        aria-label="Remove selected document"
      >
        <Trash2 size={17} />
      </button>
    </div>
  </div>
))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={uploadingDocuments}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <Plus size={17} />
              {uploadingDocuments ? "Submitting..." : "Submit Upload Request"}
            </button>
          </div>
        </form>

        {/* EXISTING DOCUMENTS */}
        <div className="mt-7 border-t border-slate-200 pt-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">
            Uploaded Documents ({documents.length})
          </h3>

          {documents.length === 0 ? (
            <div className="rounded-lg bg-slate-50 p-6 text-center">
              <FileText
                size={30}
                className="mx-auto mb-2 text-slate-400"
              />
              <p className="text-sm text-slate-500">
                No documents uploaded yet.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {documents.map((doc) => {
                const documentUrl = doc.filePath?.startsWith("http")
                  ? doc.filePath
                  : `${serverUrl}/uploads/${doc.filePath}`;
console.log("Document filePath:", doc.filePath);
console.log("Document URL:", documentUrl);
                return (
                  <div
                    key={doc._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
                        <FileText size={21} />
                      </div>

                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-800">
                          {doc.documentName || doc.originalName}
                        </p>

                        <p className="truncate text-xs text-slate-500">
                          {doc.originalName}
                        </p>

                        <p className="text-xs text-slate-400">
                          {doc.uploadedAt
                            ? new Date(doc.uploadedAt).toLocaleDateString()
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      <a
                        href={documentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-800"
                      >
                        <Eye size={19} />
                        View
                      </a>
<button
  type="button"
  onClick={() => handleDocumentDownload(doc)}
  className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 hover:text-emerald-800"
>
  <Download size={19} />
  Download
</button>

                      <button
                        type="button"
                        onClick={() => handleDeleteDocument(doc._id)}
                        disabled={deletingDocumentId === doc._id}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-red-500 hover:text-red-700 disabled:opacity-50"
                      >
                        <Trash2 size={19} />
                        {deletingDocumentId === doc._id
                          ? "Sending..."
                          : "Request Delete"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* CHANGE PASSWORD */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
            <LockKeyhole size={21} />
          </div>

          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Change Password
            </h2>

            <p className="text-sm text-slate-500">
              Your password will change only after HR approval.
            </p>
          </div>
        </div>

        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div>
            <label className="text-sm font-medium text-slate-700">
              Current password
            </label>

            <div className="relative">
              <input
                type={showCurrentPassword ? "text" : "password"}
                autoComplete="current-password"
                value={passwordForm.currentPassword}
                onChange={(event) =>
                  setPasswordForm((previous) => ({
                    ...previous,
                    currentPassword: event.target.value,
                  }))
                }
                required
                className={`${fieldClass} pr-11`}
              />

              <button
                type="button"
                onClick={() =>
                  setShowCurrentPassword((previous) => !previous)
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-indigo-600"
                aria-label={
                  showCurrentPassword
                    ? "Hide current password"
                    : "Show current password"
                }
              >
                {showCurrentPassword ? (
                  <EyeOff size={19} />
                ) : (
                  <Eye size={19} />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              New password
            </label>

            <div className="relative">
              <input
                type={showNewPassword ? "text" : "password"}
                autoComplete="new-password"
                minLength={6}
                value={passwordForm.newPassword}
                onChange={(event) =>
                  setPasswordForm((previous) => ({
                    ...previous,
                    newPassword: event.target.value,
                  }))
                }
                required
                className={`${fieldClass} pr-11`}
              />

              <button
                type="button"
                onClick={() =>
                  setShowNewPassword((previous) => !previous)
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-indigo-600"
                aria-label={
                  showNewPassword ? "Hide new password" : "Show new password"
                }
              >
                {showNewPassword ? (
                  <EyeOff size={19} />
                ) : (
                  <Eye size={19} />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Confirm password
            </label>

            <div className="relative">
              <input
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                className={`${fieldClass} pr-11`}
              />

              <button
                type="button"
                onClick={() =>
                  setShowConfirmPassword((previous) => !previous)
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-indigo-600"
                aria-label={
                  showConfirmPassword
                    ? "Hide confirm password"
                    : "Show confirm password"
                }
              >
                {showConfirmPassword ? (
                  <EyeOff size={19} />
                ) : (
                  <Eye size={19} />
                )}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={changingPassword}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {changingPassword
                ? "Submitting..."
                : "Submit Password Request"}
            </button>
          </div>
        </form>
      </section>

      <ImageCropper
        file={cropFile}
        onCancel={() => setCropFile(null)}
        onCrop={handleProfileImageCrop}
      />
    </div>
  );
};

export default EmployeeProfile;