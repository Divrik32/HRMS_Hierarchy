
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Eye,
  EyeOff,
  User,
  Mail,
  Shield,
  LockKeyhole,
  ImagePlus,
  Building2,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../api/axios";
import ImageCropper from "../../components/common/ImageCropper";

const RegisterCompanyAdmin = () => {
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companies, setCompanies] = useState([]);
  const [cropFile, setCropFile] = useState(null);

  const [formData, setFormData] = useState({
    superAdminId: "",
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    companyId: "",
    profilePicture: null,
  });

  // =========================================
  // FETCH COMPANIES
  // =========================================

  useEffect(() => {
    const fetchCompanies = async () => {
      try {
        setCompaniesLoading(true);

        const response = await api.get("/companies");

        if (!response.data.success) {
          throw new Error(
            response.data.message || "Failed to fetch companies."
          );
        }

        setCompanies(response.data.companies || []);
      } catch (error) {
        toast.error(
          error.response?.data?.message ||
            error.message ||
            "Unable to fetch companies."
        );
      } finally {
        setCompaniesLoading(false);
      }
    };

    fetchCompanies();
  }, []);

  // =========================================
  // HANDLE INPUT CHANGE
  // =========================================

  const handleChange = (e) => {
    const { name, value, files } = e.target;

    if (name === "profilePicture") {
      const file = files?.[0];

      if (!file) return;

      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
      ];

      if (!allowedTypes.includes(file.type)) {
        toast.error(
          "Only JPG, JPEG, PNG and WebP images are allowed."
        );
        e.target.value = "";
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        toast.error("Profile picture must not exceed 5 MB.");
        e.target.value = "";
        return;
      }

      setCropFile(file);
      e.target.value = "";
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // =========================================
  // HANDLE PROFILE IMAGE CROP
  // =========================================

  const handleProfileImageCrop = (croppedFile) => {
    setFormData((prev) => ({
      ...prev,
      profilePicture: croppedFile,
    }));

    setCropFile(null);
  };

  // =========================================
  // HANDLE FORM SUBMIT
  // =========================================

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    if (!formData.companyId) {
      toast.error("Please select a company.");
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    if (formData.password.length < 8) {
      toast.error("Password must contain at least 8 characters.");
      return;
    }

    if (
      formData.profilePicture &&
      !formData.profilePicture.type.startsWith("image/")
    ) {
      toast.error("Please select a valid image file.");
      return;
    }

    if (
      formData.profilePicture &&
      formData.profilePicture.size > 5 * 1024 * 1024
    ) {
      toast.error("Profile picture must be smaller than 5 MB.");
      return;
    }

    const data = new FormData();

    data.append("superAdminId", formData.superAdminId.trim());
    data.append("name", formData.fullName.trim());
    data.append("email", formData.email.trim().toLowerCase());
    data.append("password", formData.password);
    data.append("companyId", formData.companyId);
    data.append("role", "admin");

    if (formData.profilePicture) {
      data.append("profilePic", formData.profilePicture);
    }

    setLoading(true);

    const toastId = toast.loading("Creating Company Admin account...");

    try {
      const response = await api.post(
        "/super-admin/create-company-admin",
        data
      );

      const result = response.data;

      if (!result.success) {
        throw new Error(
          result.message || "Failed to create Company Admin account."
        );
      }

      toast.update(toastId, {
        render:
          result.message ||
          "Company Admin account created successfully.",
        type: "success",
        isLoading: false,
        autoClose: 2000,
      });

      setFormData({
        superAdminId: "",
        fullName: "",
        email: "",
        password: "",
        confirmPassword: "",
        companyId: "",
        profilePicture: null,
      });
      
      setShowPassword(false);
      setShowConfirmPassword(false);
      setCropFile(null);
      
      e.target.reset();
    } catch (error) {
      toast.update(toastId, {
        render:
          error.response?.data?.message ||
          error.message ||
          "Unable to connect to the server. Please try again.",
        type: "error",
        isLoading: false,
        autoClose: 4000,
      });
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    "w-full pl-11 pr-4 py-3 border border-slate-300 rounded-xl text-slate-800 placeholder:text-slate-400 bg-white outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100";

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8">

        {/* HEADER */}

        <div className="text-center mb-8">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
            <Building2 size={28} />
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-slate-800">
            Register Company Administrator
          </h1>

          <p className="mt-3 text-sm sm:text-base leading-6 text-slate-500">
            Create an administrator account to manage a specific company.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">

          {/* ADMIN ID */}

          <div>
            <label
              htmlFor="superAdminId"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Company Admin ID
            </label>

            <div className="relative">
              <Shield
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="superAdminId"
                name="superAdminId"
                type="text"
                value={formData.superAdminId}
                onChange={handleChange}
                placeholder="Enter Company Admin ID"
                autoComplete="username"
                required
                className={inputClass}
              />
            </div>
          </div>

          {/* FULL NAME */}

          <div>
            <label
              htmlFor="fullName"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Full Name
            </label>

            <div className="relative">
              <User
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="fullName"
                name="fullName"
                type="text"
                value={formData.fullName}
                onChange={handleChange}
                placeholder="Enter Full Name"
                autoComplete="name"
                required
                className={inputClass}
              />
            </div>
          </div>

          {/* EMAIL */}

          <div>
            <label
              htmlFor="email"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Email Address
            </label>

            <div className="relative">
              <Mail
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="email"
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="Enter Email Address"
                autoComplete="email"
                required
                className={inputClass}
              />
            </div>
          </div>

          {/* COMPANY SELECTION */}

          <div>
            <label
              htmlFor="companyId"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Select Company
            </label>

            <div className="relative">
              <Building2
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <select
                id="companyId"
                name="companyId"
                value={formData.companyId}
                onChange={handleChange}
                required
                disabled={companiesLoading || loading}
                className={`${inputClass} appearance-none`}
              >
                <option value="">
                  {companiesLoading
                    ? "Loading companies..."
                    : "Select a Company"}
                </option>

                {companies.map((company) => (
                  <option
                    key={company._id}
                    value={company._id}
                  >
                    {company.companyName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* PASSWORD */}

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Password
            </label>

            <div className="relative">
              <LockKeyhole
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={formData.password}
                onChange={handleChange}
                placeholder="Create Password"
                autoComplete="new-password"
                minLength={8}
                required
                className={`${inputClass} pr-12`}
              />

              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-700"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {/* CONFIRM PASSWORD */}

          <div>
            <label
              htmlFor="confirmPassword"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Confirm Password
            </label>

            <div className="relative">
              <LockKeyhole
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="Confirm Password"
                autoComplete="new-password"
                minLength={8}
                required
                className={`${inputClass} pr-12`}
              />

              <button
                type="button"
                onClick={() =>
                  setShowConfirmPassword((prev) => !prev)
                }
                aria-label={
                  showConfirmPassword
                    ? "Hide confirm password"
                    : "Show confirm password"
                }
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-700"
              >
                {showConfirmPassword ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </div>
          </div>

          {/* PROFILE PICTURE */}

          <div>
            <label
              htmlFor="profilePicture"
              className="block text-sm font-semibold text-slate-700 mb-2"
            >
              Profile Picture
            </label>

            <div className="relative">
              <ImagePlus
                size={19}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="profilePicture"
                name="profilePicture"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleChange}
                className="w-full border border-slate-300 rounded-xl pl-11 pr-3 py-3 text-sm text-slate-600 file:mr-3 file:border-0 file:rounded-lg file:bg-blue-50 file:px-3 file:py-2 file:font-medium file:text-blue-700 hover:file:bg-blue-100"
              />

              {formData.profilePicture && (
                <div className="mt-3 flex items-center gap-3">
                  <img
                    src={URL.createObjectURL(formData.profilePicture)}
                    alt="Profile Picture Preview"
                    className="h-16 w-16 rounded-full border object-cover"
                  />

                  <p className="text-xs text-slate-500">
                    Selected: {formData.profilePicture.name}
                  </p>
                </div>
              )}

              <p className="mt-2 text-xs text-slate-500">
                JPG, JPEG, PNG or WebP. Maximum file size: 5 MB.
              </p>
            </div>
          </div>

          {/* SUBMIT */}

          <button
            type="submit"
            disabled={loading || companiesLoading || !companies.length}
            className="w-full bg-blue-700 hover:bg-blue-800 active:bg-blue-900 disabled:bg-blue-400 disabled:cursor-not-allowed text-white py-3.5 rounded-xl font-semibold shadow-md shadow-blue-700/20 transition duration-200 focus:outline-none focus:ring-4 focus:ring-blue-200"
          >
            {loading
              ? "Creating Account..."
              : "Create Company Admin Account"}
          </button>
        </form>

        {/* FOOTER */}

        <div className="mt-7 text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-semibold text-blue-700 hover:text-blue-900 hover:underline"
          >
            Sign In
          </Link>
        </div>

        <ImageCropper
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onCrop={handleProfileImageCrop}
        />

      </div>
    </div>
  );
};

export default RegisterCompanyAdmin;