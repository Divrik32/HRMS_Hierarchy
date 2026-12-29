import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Employee from "../models/Employee.js";
import Company from "../models/Company.js";
import Department from "../models/Department.js";
import Role from "../models/Role.js";
import sendEmail from "../utils/sendEmail.js";
import fs from "fs/promises";
import path from "path";
import ProfileChangeRequest from "../models/ProfileChangeRequest.js";
import crypto from "crypto";

// =====================================================
// PROFILE CHANGE FILE HELPERS
// =====================================================

const getPendingFilePath = (employeeId, fileName) =>
  path.resolve(
    process.cwd(),
    "uploads",
    "profile-change-requests",
    String(employeeId),
    path.basename(fileName)
  );

const getActiveFilePath = (fileName) =>
  path.resolve(
    process.cwd(),
    "uploads",
    path.basename(fileName)
  );

const deleteLocalFile = async (fileName) => {
  if (!fileName || typeof fileName !== "string") return;

  try {
    await fs.unlink(getActiveFilePath(fileName));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Active file deletion error:", error);
    }
  }
};

const removePendingFile = async (employeeId, fileName) => {
  if (!fileName || typeof fileName !== "string") return;

  try {
    await fs.unlink(getPendingFilePath(employeeId, fileName));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Pending file deletion error:", error);
    }
  }
};

// Copy pending file to active uploads.
// Pending file remains until approval succeeds.
const copyPendingFileToActive = async (employeeId, fileName) => {
  const safeName = path.basename(fileName);

  const sourcePath = getPendingFilePath(employeeId, safeName);

  const activeFileName =
    `${Date.now()}-${crypto.randomBytes(5).toString("hex")}-${safeName}`;

  const destinationPath = getActiveFilePath(activeFileName);

  await fs.copyFile(sourcePath, destinationPath);

  return activeFileName;
};

// =====================================================
// CREATE EMPLOYEE
// =====================================================

export const createEmployee = async (req, res) => {
  try {
    const {
      name,
      empId,
      phone,
      presentAddress,
      gender,
      email,
      password,
      companyId,
      departmentId,
      roleId,
      ipAddress,
      macAddress,
      employmentType,
      employeeLocation,
    } = req.body;

    if (
      !name ||
      !empId ||
      !phone ||
      !presentAddress ||
      !gender ||
      !email ||
      !password ||
      !companyId ||
      !departmentId ||
      !roleId ||
      !employmentType ||
      !employeeLocation
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Name, employee ID, phone, address, gender, email, password, company, department, role, employment type and employee location are required",
      });
    }

    const allowedEmploymentTypes = [
      "Permanent",
      "Daily Wages",
      "Trainee",
      "Contractual",
    ];

    if (!allowedEmploymentTypes.includes(employmentType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employment type",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company ID",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(departmentId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid department ID",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(roleId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid role ID",
      });
    }

    const company = await Company.findById(companyId);

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const department = await Department.findOne({
      _id: departmentId,
      companyId,
    });

    if (!department) {
      return res.status(400).json({
        success: false,
        message: "Department does not belong to this company",
      });
    }

    const role = await Role.findOne({
      _id: roleId,
      companyId,
    });

    if (!role) {
      return res.status(400).json({
        success: false,
        message: "Role does not belong to this company",
      });
    }

    const normalizedEmpId = empId.trim().toUpperCase();
    const normalizedEmail = email.trim().toLowerCase();

    const existingEmpId = await Employee.findOne({
      empId: normalizedEmpId,
    });

    if (existingEmpId) {
      return res.status(400).json({
        success: false,
        message: "Employee ID already exists",
      });
    }

    const existingEmail = await Employee.findOne({
      email: normalizedEmail,
      companyId,
    });

    if (existingEmail) {
      return res.status(400).json({
        success: false,
        message: "This email already exists in this company",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const employee = await Employee.create({
      name: name.trim(),
      empId: normalizedEmpId,
      profilePic: req.files?.profilePic?.[0]?.filename || "",
      documents: (req.files?.documents || []).map((file) => ({
        documentName:
          path.parse(file.originalname).name || "Document",
        fileName: file.filename,
        originalName: file.originalname,
        fileType: file.mimetype,
        filePath: file.filename,
        uploadedAt: new Date(),
      })),
      phone: phone.trim(),
      presentAddress: presentAddress.trim(),
      gender,
      email: normalizedEmail,
      password: hashedPassword,
      companyId,
      departmentId,
      roleId,
      employmentType,
      employeeLocation: employeeLocation.trim(),
      ipAddress:
        typeof ipAddress === "string" ? ipAddress.trim() : "",
      macAddress:
        typeof macAddress === "string" ? macAddress.trim() : "",
    });

    const employeeResponse = employee.toObject();

    delete employeeResponse.password;
    delete employeeResponse.resetOtp;
    delete employeeResponse.resetOtpExpire;

    return res.status(201).json({
      success: true,
      message: "Employee created successfully",
      employee: employeeResponse,
    });
  } catch (error) {
    console.error("Create Employee Error:", error);

    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "Employee ID or email already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to create employee",
      error: error.message,
    });
  }
};

// =====================================================
// EMPLOYEE LOGIN
// =====================================================

export const loginEmployee = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const employee = await Employee.findOne({
      email: email.toLowerCase().trim(),
    });

    if (!employee) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    if (employee.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Employee account is inactive",
      });
    }

    const isPasswordMatch = await bcrypt.compare(
      password,
      employee.password
    );

    if (!isPasswordMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      {
        id: employee._id,
        role: "employee",
        companyId: employee.companyId,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    res.cookie("employeeToken", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite:
        process.env.NODE_ENV === "production" ? "none" : "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      success: true,
      message: "Employee login successful",
      employee: {
        _id: employee._id,
        name: employee.name,
        empId: employee.empId,
        profilePic: employee.profilePic,
        phone: employee.phone,
        email: employee.email,
        gender: employee.gender,
        companyId: employee.companyId,
        departmentId: employee.departmentId,
        roleId: employee.roleId,
        status: employee.status,
      },
    });
  } catch (error) {
    console.error("Employee Login Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to login employee",
      error: error.message,
    });
  }
};

// =====================================================
// EMPLOYEE LOGOUT
// =====================================================

export const logoutEmployee = async (req, res) => {
  try {
    res.clearCookie("employeeToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite:
        process.env.NODE_ENV === "production" ? "none" : "lax",
    });

    return res.status(200).json({
      success: true,
      message: "Employee logout successful",
    });
  } catch (error) {
    console.error("Employee Logout Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to logout employee",
      error: error.message,
    });
  }
};

// =====================================================
// GET EMPLOYEE PROFILE
// =====================================================

export const getEmployeeProfile = async (req, res) => {
  try {
    const employee = await Employee.findById(req.user.id)
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName companyType")
      .populate("departmentId", "departmentName")
      .populate("roleId", "roleName");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      employee,
    });
  } catch (error) {
    console.error("Get Employee Profile Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get employee profile",
      error: error.message,
    });
  }
};

// =====================================================
// GET ALL EMPLOYEES
// =====================================================

export const getAllEmployees = async (req, res) => {
  try {
    const employees = await Employee.find()
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName")
      .populate("departmentId", "departmentName")
      .populate("roleId", "roleName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: employees.length,
      employees,
    });
  } catch (error) {
    console.error("Get All Employees Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get employees",
      error: error.message,
    });
  }
};

// =====================================================
// GET COMPANY EMPLOYEES
// =====================================================

export const getCompanyEmployees = async (req, res) => {
  try {
    const { companyId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company ID",
      });
    }

    const company = await Company.findById(companyId);

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const employees = await Employee.find({
      companyId,
    })
      .select("-password -resetOtp -resetOtpExpire")
      .populate("departmentId", "departmentName")
      .populate("roleId", "roleName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: employees.length,
      employees,
    });
  } catch (error) {
    console.error("Get Company Employees Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get company employees",
      error: error.message,
    });
  }
};

// =====================================================
// GET DEPARTMENT EMPLOYEES
// =====================================================

export const getDepartmentEmployees = async (req, res) => {
  try {
    const { departmentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(departmentId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid department ID",
      });
    }

    const department = await Department.findById(departmentId);

    if (!department) {
      return res.status(404).json({
        success: false,
        message: "Department not found",
      });
    }

    const employees = await Employee.find({
      departmentId,
    })
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName")
      .populate("roleId", "roleName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: employees.length,
      employees,
    });
  } catch (error) {
    console.error("Get Department Employees Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get department employees",
      error: error.message,
    });
  }
};

// =====================================================
// GET ROLE EMPLOYEES
// =====================================================

export const getRoleEmployees = async (req, res) => {
  try {
    const { roleId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(roleId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid role ID",
      });
    }

    const role = await Role.findById(roleId);

    if (!role) {
      return res.status(404).json({
        success: false,
        message: "Role not found",
      });
    }

    const employees = await Employee.find({
      roleId,
    })
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName")
      .populate("departmentId", "departmentName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: employees.length,
      employees,
    });
  } catch (error) {
    console.error("Get Role Employees Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get role employees",
      error: error.message,
    });
  }
};

// =====================================================
// GET SINGLE EMPLOYEE
// =====================================================

export const getEmployeeById = async (req, res) => {
  try {
    const { employeeId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await Employee.findById(employeeId)
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName companyType")
      .populate("departmentId", "departmentName")
      .populate("roleId", "roleName");

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    return res.status(200).json({
      success: true,
      employee,
    });
  } catch (error) {
    console.error("Get Employee Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get employee",
      error: error.message,
    });
  }
};

// =====================================================
// UPDATE EMPLOYEE - SUPER ADMIN
// =====================================================
export const updateEmployee = async (req, res) => {
  const uploadedFiles = [
    ...(req.files?.profilePic || []),
    ...(req.files?.documents || []),
  ];

  try {
    const { employeeId } = req.params;

    const {
      name,
      phone,
      presentAddress,
      gender,
      email,
      companyId,
      departmentId,
      roleId,
      ipAddress,
      macAddress,
      newPassword,
      employmentType,
      employeeLocation,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await Employee.findById(employeeId);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    // Validate required Employment Type and Employee Location.
    const allowedEmploymentTypes = [
      "Permanent",
      "Daily Wages",
      "Trainee",
      "Contractual",
    ];

    const finalEmploymentType =
      employmentType !== undefined
        ? employmentType
        : employee.employmentType;

    const finalEmployeeLocation =
      employeeLocation !== undefined
        ? employeeLocation
        : employee.employeeLocation;

    if (!finalEmploymentType) {
      return res.status(400).json({
        success: false,
        message: "Employment type is required",
      });
    }

    if (!allowedEmploymentTypes.includes(finalEmploymentType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employment type",
      });
    }

    if (
      typeof finalEmployeeLocation !== "string" ||
      !finalEmployeeLocation.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Employee location is required",
      });
    }

    employee.employmentType = finalEmploymentType;
    employee.employeeLocation = finalEmployeeLocation.trim();

    const finalCompanyId = companyId || employee.companyId;
    const finalDepartmentId = departmentId || employee.departmentId;
    const finalRoleId = roleId || employee.roleId;

    if (
      !mongoose.Types.ObjectId.isValid(finalCompanyId) ||
      !mongoose.Types.ObjectId.isValid(finalDepartmentId) ||
      !mongoose.Types.ObjectId.isValid(finalRoleId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid company, department or role ID",
      });
    }

    const company = await Company.findById(finalCompanyId);

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const department = await Department.findOne({
      _id: finalDepartmentId,
      companyId: finalCompanyId,
    });

    if (!department) {
      return res.status(400).json({
        success: false,
        message: "Department does not belong to this company",
      });
    }

    const role = await Role.findOne({
      _id: finalRoleId,
      companyId: finalCompanyId,
    });

    if (!role) {
      return res.status(400).json({
        success: false,
        message: "Role does not belong to this company",
      });
    }

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          success: false,
          message: "Name cannot be empty",
        });
      }

      employee.name = name.trim();
    }

    const profilePicFile = req.files?.profilePic?.[0];

    if (profilePicFile) {
      employee.profilePic = profilePicFile.filename;
    }

    if (phone !== undefined) {
      if (typeof phone !== "string" || !phone.trim()) {
        return res.status(400).json({
          success: false,
          message: "Phone cannot be empty",
        });
      }

      employee.phone = phone.trim();
    }

    if (presentAddress !== undefined) {
      if (
        typeof presentAddress !== "string" ||
        !presentAddress.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Present address cannot be empty",
        });
      }

      employee.presentAddress = presentAddress.trim();
    }

    if (gender !== undefined) {
      if (!["Male", "Female", "Other"].includes(gender)) {
        return res.status(400).json({
          success: false,
          message: "Invalid gender",
        });
      }

      employee.gender = gender;
    }

    if (email !== undefined) {
      if (typeof email !== "string" || !email.trim()) {
        return res.status(400).json({
          success: false,
          message: "Email cannot be empty",
        });
      }

      const normalizedEmail = email.trim().toLowerCase();

      const existingEmail = await Employee.findOne({
        email: normalizedEmail,
        _id: { $ne: employee._id },
      });

      if (existingEmail) {
        return res.status(409).json({
          success: false,
          message: "Employee email already exists",
        });
      }

      employee.email = normalizedEmail;
    }

    // Update IP Address and MAC Address only when provided.
    if (ipAddress !== undefined) {
      if (typeof ipAddress !== "string") {
        return res.status(400).json({
          success: false,
          message: "IP address must be a string",
        });
      }

      employee.ipAddress = ipAddress.trim();
    }

    if (macAddress !== undefined) {
      if (typeof macAddress !== "string") {
        return res.status(400).json({
          success: false,
          message: "MAC address must be a string",
        });
      }

      employee.macAddress = macAddress.trim();
    }

    employee.companyId = finalCompanyId;
    employee.departmentId = finalDepartmentId;
    employee.roleId = finalRoleId;

    const uploadedDocuments = req.files?.documents || [];

    if (uploadedDocuments.length > 0) {
      employee.documents.push(
        ...uploadedDocuments.map((file) => ({
          documentName:
            path.parse(file.originalname).name || "Document",
          fileName: file.filename,
          originalName: file.originalname,
          fileType: file.mimetype,
          filePath: file.filename,
          uploadedAt: new Date(),
        }))
      );
    }

    // Super Admin can directly update employee password.
    if (newPassword !== undefined) {
      if (
        typeof newPassword !== "string" ||
        newPassword.trim().length < 6
      ) {
        return res.status(400).json({
          success: false,
          message: "Password must be at least 6 characters long",
        });
      }

      employee.password = await bcrypt.hash(newPassword, 10);

      employee.resetOtp = "";
      employee.resetOtpExpire = null;
    }

    await employee.save();

    const employeeResponse = await Employee.findById(employee._id)
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName")
      .populate("departmentId", "departmentName")
      .populate("roleId", "roleName");

    return res.status(200).json({
      success: true,
      message: "Employee updated successfully",
      employee: employeeResponse,
    });
  } catch (error) {
    console.error("Update Employee Error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Employee email or employee ID already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update employee",
      error: error.message,
    });
  }
};

// =====================================================
// EMPLOYEE — DIRECT PASSWORD CHANGE
// No HR approval required.
// =====================================================

export const updateEmployeePassword = async (req, res) => {
  try {
    const employeeId = req.user.id;

    if (
      req.params.employeeId &&
      String(req.params.employeeId) !== String(employeeId)
    ) {
      return res.status(403).json({
        success: false,
        message: "You can only change your own password.",
      });
    }

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required.",
      });
    }

    if (
      typeof newPassword !== "string" ||
      newPassword.length < 6
    ) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 6 characters.",
      });
    }

    const employee = await Employee.findOne({
      _id: employeeId,
      status: "active",
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found.",
      });
    }

    const isPasswordMatch = await bcrypt.compare(
      currentPassword,
      employee.password
    );

    if (!isPasswordMatch) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    employee.password = await bcrypt.hash(newPassword, 10);

    await employee.save();

    return res.status(200).json({
      success: true,
      message: "Password changed successfully.",
    });
  } catch (error) {
    console.error("Employee Password Change Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to change password.",
    });
  }
};

// =====================================================
// UPDATE EMPLOYEE STATUS
// =====================================================

export const updateEmployeeStatus = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    if (!status || !["active", "inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be either active or inactive",
      });
    }

    const employee = await Employee.findById(employeeId);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    employee.status = status;

    await employee.save();

    return res.status(200).json({
      success: true,
      message: `Employee ${status} successfully`,
      employee: {
        _id: employee._id,
        name: employee.name,
        empId: employee.empId,
        status: employee.status,
      },
    });
  } catch (error) {
    console.error("Update Employee Status Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update employee status",
      error: error.message,
    });
  }
};

// =====================================================
// DELETE EMPLOYEE
// =====================================================

export const deleteEmployee = async (req, res) => {
  try {
    const { employeeId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee ID",
      });
    }

    const employee = await Employee.findById(employeeId);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    await Employee.findByIdAndDelete(employeeId);

    return res.status(200).json({
      success: true,
      message: "Employee deleted successfully",
    });
  } catch (error) {
    console.error("Delete Employee Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete employee",
      error: error.message,
    });
  }
};

// =====================================================
// GET MY EMPLOYEE PROFILE
// =====================================================

export const getMyEmployeeProfile = async (req, res) => {
  try {
    const employee = await Employee.findOne({
      _id: req.user.id,
      status: "active",
    })
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName companyType")
      .populate("departmentId", "departmentName")
      .populate({
        path: "roleId",
        select: "roleName parentRoleId",
        populate: {
          path: "parentRoleId",
          select: "roleName",
        },
      });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee profile not found",
      });
    }

    const joiningDate = employee.createdAt
      ? new Date(employee.createdAt).toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
        })
      : "—";

    const parentRoleId = employee.roleId?.parentRoleId?._id;

    let reportsTo = "—";

    if (parentRoleId) {
      const parentRoleEmployees = await Employee.find({
        companyId: employee.companyId._id,
        roleId: parentRoleId,
      })
        .select("name")
        .sort({ name: 1 })
        .lean();

      reportsTo =
        parentRoleEmployees
          .map((emp) => emp.name)
          .filter(Boolean)
          .join(", ") || "—";
    }

    const employeeResponse = employee.toObject();

    employeeResponse.joiningDate = joiningDate;
    employeeResponse.reportsTo = reportsTo;

    return res.status(200).json({
      success: true,
      message: "Your profile fetched successfully",
      employee: employeeResponse,
    });
  } catch (error) {
    console.error("Get My Employee Profile Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get your profile",
      error: error.message,
    });
  }
};

// =====================================================
// UPDATE MY EMPLOYEE PROFILE
// Normal fields update immediately.
// Picture/documents require HR approval.
// =====================================================

export const updateMyEmployeeProfile = async (req, res) => {
  const createdRequests = [];

  const pendingFiles = [
    ...(req.files?.profilePic || []),
    ...(req.files?.documents || []),
  ];

  let normalFieldsSaved = false;

  try {
    const {
      name,
      phone,
      presentAddress,
      gender,
      email,
      removeProfilePic,
      profilePicAction,
      documentActions: documentActionsRaw,
    } = req.body;

    const employee = await Employee.findOne({
      _id: req.user.id,
      status: "active",
    });

    if (!employee) {
      const error = new Error("Employee profile not found");
      error.statusCode = 404;
      throw error;
    }

    const profilePicFile = req.files?.profilePic?.[0] || null;
    const uploadedDocuments = req.files?.documents || [];

// -----------------------------------------
// PROFILE DETAILS CHANGE REQUEST
// -----------------------------------------

const requestedProfileDetails = {};

const editableFields = [
  "name",
  "phone",
  "presentAddress",
  "gender",
  "email",
];

const normalizeProfileValue = (field, value) => {
  if (typeof value !== "string") {
    throw new Error(`${field} must be a string`);
  }

  const trimmedValue = value.trim();

  if (!trimmedValue) {
    throw new Error(`${field} cannot be empty`);
  }

  if (field === "email") {
    return trimmedValue.toLowerCase();
  }

  return trimmedValue;
};

for (const field of editableFields) {
  if (req.body[field] === undefined) {
    continue;
  }

  const newValue = normalizeProfileValue(
    field,
    req.body[field]
  );

  if (
    field === "gender" &&
    !["Male", "Female", "Other"].includes(newValue)
  ) {
    throw new Error("Gender must be Male, Female or Other");
  }

  const oldValue =
    typeof employee[field] === "string"
      ? employee[field].trim()
      : employee[field] || "";

  if (newValue !== oldValue) {
    requestedProfileDetails[field] = newValue;
  }
}

// Create one request for all changed profile details.
if (Object.keys(requestedProfileDetails).length > 0) {
  const existingProfileDetailsRequest =
    await ProfileChangeRequest.findOne({
      employeeId: employee._id,
      requestType: "PROFILE_DETAILS",
      status: { $in: ["Pending", "Processing"] },
    });

  if (existingProfileDetailsRequest) {
    const error = new Error(
      "A profile details change request is already pending"
    );

    error.statusCode = 409;
    throw error;
  }

  // Validate email uniqueness before creating request.
  if (requestedProfileDetails.email) {
    const existingEmail = await Employee.findOne({
      email: requestedProfileDetails.email,
      _id: { $ne: employee._id },
    });

    if (existingEmail) {
      const error = new Error(
        "This email is already used by another employee"
      );

      error.statusCode = 409;
      throw error;
    }
  }

  const oldData = {};
  const newData = {};

  for (const field of Object.keys(requestedProfileDetails)) {
    oldData[field] = employee[field] || "";
    newData[field] = requestedProfileDetails[field];
  }

  const profileDetailsRequest =
    await ProfileChangeRequest.create({
      employeeId: employee._id,
      companyId: employee.companyId,
      requestType: "PROFILE_DETAILS",
      action: "UPDATE",
      oldData,
      newData,
    });

  createdRequests.push(profileDetailsRequest._id);
}

    // -----------------------------------------
    // PROFILE PICTURE CHANGE REQUEST
    // -----------------------------------------

    const pictureAction =
      profilePicAction ||
      (removeProfilePic === "true"
        ? "REMOVE"
        : profilePicFile
          ? "UPDATE"
          : null);

    if (pictureAction) {
      if (!["UPDATE", "REMOVE"].includes(pictureAction)) {
        throw new Error("Invalid profile picture action");
      }

      if (pictureAction === "UPDATE" && !profilePicFile) {
        throw new Error("Profile picture file is required");
      }

      if (pictureAction === "REMOVE" && profilePicFile) {
        throw new Error(
          "Cannot remove and upload profile picture together"
        );
      }

      const existingPictureRequest =
        await ProfileChangeRequest.findOne({
          employeeId: employee._id,
          requestType: "PROFILE_PICTURE",
          status: { $in: ["Pending", "Processing"] },
        });

      if (existingPictureRequest) {
        const error = new Error(
          "A profile picture request is already pending"
        );

        error.statusCode = 409;
        throw error;
      }

      const request = await ProfileChangeRequest.create({
        employeeId: employee._id,
        companyId: employee.companyId,
        requestType: "PROFILE_PICTURE",
        action: pictureAction,
        oldData: {
          profilePic: employee.profilePic || "",
        },
        newData:
          pictureAction === "UPDATE"
            ? {
                fileName: profilePicFile.filename,
                originalName: profilePicFile.originalname,
                fileType: profilePicFile.mimetype,
                filePath: profilePicFile.filename,
              }
            : null,
      });

      createdRequests.push(request._id);
    }

    // -----------------------------------------
    // DOCUMENT ACTIONS
    // -----------------------------------------

    let documentActions = [];

    if (documentActionsRaw !== undefined) {
      try {
        documentActions =
          typeof documentActionsRaw === "string"
            ? JSON.parse(documentActionsRaw)
            : documentActionsRaw;
      } catch {
        throw new Error("Invalid documentActions JSON");
      }
    }

    if (!Array.isArray(documentActions)) {
      throw new Error("documentActions must be an array");
    }

    const usedFileIndexes = new Set();

    for (const item of documentActions) {
      if (
        !item ||
        !["ADD", "UPDATE", "DELETE"].includes(item.action)
      ) {
        throw new Error("Invalid document action");
      }

      // ADD DOCUMENT
      if (item.action === "ADD") {
        const documentName =
          typeof item.documentName === "string"
            ? item.documentName.trim()
            : "";

        const fileIndex = Number(item.fileIndex);
        const file = uploadedDocuments[fileIndex];

        if (
          !documentName ||
          !Number.isInteger(fileIndex) ||
          fileIndex < 0 ||
          !file ||
          usedFileIndexes.has(fileIndex)
        ) {
          throw new Error("Invalid document ADD request");
        }

        usedFileIndexes.add(fileIndex);

        const request = await ProfileChangeRequest.create({
          employeeId: employee._id,
          companyId: employee.companyId,
          requestType: "DOCUMENT",
          action: "ADD",
          newData: {
            documentName,
            fileName: file.filename,
            originalName: file.originalname,
            fileType: file.mimetype,
            filePath: file.filename,
          },
        });

        createdRequests.push(request._id);
      }

      // UPDATE DOCUMENT
      if (item.action === "UPDATE") {
        const documentName =
          typeof item.documentName === "string"
            ? item.documentName.trim()
            : "";

        const fileIndex = Number(item.fileIndex);
        const file = uploadedDocuments[fileIndex];

        if (
          !mongoose.Types.ObjectId.isValid(item.documentId) ||
          !documentName ||
          !Number.isInteger(fileIndex) ||
          fileIndex < 0 ||
          !file ||
          usedFileIndexes.has(fileIndex)
        ) {
          throw new Error("Invalid document UPDATE request");
        }

        usedFileIndexes.add(fileIndex);

        const oldDocument = employee.documents.id(
          item.documentId
        );

        if (!oldDocument) {
          throw new Error("Document to update was not found");
        }

        const existingRequest =
          await ProfileChangeRequest.findOne({
            employeeId: employee._id,
            targetDocumentId: oldDocument._id,
            status: { $in: ["Pending", "Processing"] },
          });

        if (existingRequest) {
          const error = new Error(
            "A pending request already exists for this document"
          );

          error.statusCode = 409;
          throw error;
        }

        const request = await ProfileChangeRequest.create({
          employeeId: employee._id,
          companyId: employee.companyId,
          requestType: "DOCUMENT",
          action: "UPDATE",
          targetDocumentId: oldDocument._id,
          oldData: oldDocument.toObject(),
          newData: {
            documentName,
            fileName: file.filename,
            originalName: file.originalname,
            fileType: file.mimetype,
            filePath: file.filename,
          },
        });

        createdRequests.push(request._id);
      }

      // DELETE DOCUMENT
      if (item.action === "DELETE") {
        if (!mongoose.Types.ObjectId.isValid(item.documentId)) {
          throw new Error("Invalid document ID");
        }

        const oldDocument = employee.documents.id(
          item.documentId
        );

        if (!oldDocument) {
          throw new Error("Document to delete was not found");
        }

        const existingRequest =
          await ProfileChangeRequest.findOne({
            employeeId: employee._id,
            targetDocumentId: oldDocument._id,
            status: { $in: ["Pending", "Processing"] },
          });

        if (existingRequest) {
          const error = new Error(
            "A pending request already exists for this document"
          );

          error.statusCode = 409;
          throw error;
        }

        const request = await ProfileChangeRequest.create({
          employeeId: employee._id,
          companyId: employee.companyId,
          requestType: "DOCUMENT",
          action: "DELETE",
          targetDocumentId: oldDocument._id,
          oldData: oldDocument.toObject(),
        });

        createdRequests.push(request._id);
      }
    }

    if (usedFileIndexes.size !== uploadedDocuments.length) {
      throw new Error(
        "Every uploaded document must have a matching ADD or UPDATE action"
      );
    }

// Profile details, picture and documents are saved
// only after HR approval.
// Requests have been created successfully.
normalFieldsSaved = true;

    const updatedEmployee = await Employee.findById(employee._id)
      .select("-password -resetOtp -resetOtpExpire")
      .populate("companyId", "companyName companyType")
      .populate("departmentId", "departmentName")
      .populate("roleId", "roleName");

    const requestSummaries = await ProfileChangeRequest.find({
      _id: { $in: createdRequests },
    })
      .select("-passwordHash")
      .lean();

    return res.status(200).json({
      success: true,
      message:
        "Profile updated. Picture/document changes are waiting for HR approval.",
      employee: updatedEmployee,
      requests: requestSummaries,
    });
  } catch (error) {
    // Remove only requests created by this failed operation.
    if (!normalFieldsSaved && createdRequests.length > 0) {
      await ProfileChangeRequest.deleteMany({
        _id: { $in: createdRequests },
        status: "Pending",
      }).catch(console.error);
    }

    // If normal fields were saved, keep the related pending files
    // because the requests may already have been created successfully.
    if (!normalFieldsSaved) {
      for (const file of pendingFiles) {
        await removePendingFile(req.user.id, file.filename);
      }
    }

    console.error("Update My Employee Profile Error:", error);

    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message || "Failed to update your profile",
    });
  }
};

// =====================================================
// OTP GENERATOR
// =====================================================

const generateOtp = () =>
  Math.floor(100000 + Math.random() * 900000).toString();

// =====================================================
// FORGOT PASSWORD
// =====================================================

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const employee = await Employee.findOne({
      email: normalizedEmail,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    if (employee.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Employee account is inactive",
      });
    }

    const otp = generateOtp();

    employee.resetOtp = otp;
    employee.resetOtpExpire = new Date(Date.now() + 10 * 60 * 1000);

    await employee.save();

    try {
      await sendEmail(
        employee.email,
        "Employee Password Reset OTP",
        `
          <div style="font-family: Arial, sans-serif;">
            <h2>Password Reset</h2>
            <p>Your password reset OTP is:</p>
            <h1>${otp}</h1>
            <p>This OTP is valid for 10 minutes.</p>
            <p>If you did not request a password reset, please ignore this email.</p>
          </div>
        `
      );
    } catch (emailError) {
      employee.resetOtp = "";
      employee.resetOtpExpire = null;
      await employee.save();

      throw emailError;
    }

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully to your email",
    });
  } catch (error) {
    console.error("Employee Forgot Password Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to send OTP",
    });
  }
};

// =====================================================
// VERIFY OTP
// =====================================================

export const verifyOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: "Email and OTP are required",
      });
    }

    const employee = await Employee.findOne({
      email: email.trim().toLowerCase(),
    });

    if (!employee) {
      return res.status(400).json({
        success: false,
        message: "Invalid email or OTP",
      });
    }

    if (
      !employee.resetOtp ||
      employee.resetOtp !== String(otp).trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP",
      });
    }

    if (
      !employee.resetOtpExpire ||
      employee.resetOtpExpire.getTime() <= Date.now()
    ) {
      return res.status(400).json({
        success: false,
        message: "OTP expired. Please request a new OTP",
      });
    }

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully",
    });
  } catch (error) {
    console.error("Employee Verify OTP Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to verify OTP",
    });
  }
};

// =====================================================
// RESET PASSWORD - EXISTING OTP FLOW
// =====================================================

export const resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Email, OTP and new password are required",
      });
    }

    if (typeof newPassword !== "string" || newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long",
      });
    }

    const employee = await Employee.findOne({
      email: email.trim().toLowerCase(),
    });

    if (!employee) {
      return res.status(400).json({
        success: false,
        message: "Invalid email or OTP",
      });
    }

    if (
      !employee.resetOtp ||
      employee.resetOtp !== String(otp).trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid email or OTP",
      });
    }

    if (
      !employee.resetOtpExpire ||
      employee.resetOtpExpire.getTime() <= Date.now()
    ) {
      return res.status(400).json({
        success: false,
        message: "OTP expired. Please request a new OTP",
      });
    }

    employee.password = await bcrypt.hash(newPassword, 10);
    employee.resetOtp = "";
    employee.resetOtpExpire = null;

    await employee.save();

    return res.status(200).json({
      success: true,
      message: "Password reset successful",
    });
  } catch (error) {
    console.error("Employee Reset Password Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to reset password",
    });
  }
};

// =====================================================
// RESEND OTP
// =====================================================

export const resendOtp = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || typeof email !== "string") {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const employee = await Employee.findOne({
      email: normalizedEmail,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    if (employee.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Employee account is inactive",
      });
    }

    const otp = generateOtp();

    employee.resetOtp = otp;
    employee.resetOtpExpire = new Date(Date.now() + 10 * 60 * 1000);

    await employee.save();

    try {
      await sendEmail(
        employee.email,
        "Employee Password Reset - New OTP",
        `
          <div style="font-family: Arial, sans-serif;">
            <h2>Your New OTP</h2>
            <p>Your password reset OTP is:</p>
            <h1>${otp}</h1>
            <p>This OTP is valid for 10 minutes.</p>
          </div>
        `
      );
    } catch (emailError) {
      employee.resetOtp = "";
      employee.resetOtpExpire = null;
      await employee.save();

      throw emailError;
    }

    return res.status(200).json({
      success: true,
      message: "OTP resent successfully",
    });
  } catch (error) {
    console.error("Employee Resend OTP Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to resend OTP",
    });
  }
};

// =====================================================
// GET ALL COMPANY EMPLOYEES
// =====================================================

export const getAllCompanyEmployees = async (req, res) => {
  try {
    const companyId =
      req.user?.role === "superadmin"
        ? req.companyId
        : req.user?.companyId;

    if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid company ID.",
      });
    }

    const employees = await Employee.find({
      companyId,
      status: "active",
    })
      .select(
        "_id empId name email phone departmentId roleId profilePic status"
      )
      .populate("departmentId", "departmentName")
      .populate("roleId", "roleName")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      totalEmployees: employees.length,
      employees,
    });
  } catch (error) {
    console.error("Get All Company Employees Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch company employees.",
      error: error.message,
    });
  }
};

// =====================================================
// EMPLOYEE DOCUMENT DELETE REQUEST
// =====================================================

export const deleteMyEmployeeDocument = async (req, res) => {
  try {
    const employee = await Employee.findOne({
      _id: req.user.id,
      status: "active",
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.documentId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid document ID.",
      });
    }

    const document = employee.documents.id(req.params.documentId);

    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found.",
      });
    }

    const existingRequest = await ProfileChangeRequest.findOne({
      employeeId: employee._id,
      targetDocumentId: document._id,
      status: { $in: ["Pending", "Processing"] },
    });

    if (existingRequest) {
      return res.status(409).json({
        success: false,
        message: "A request already exists for this document.",
      });
    }

    const request = await ProfileChangeRequest.create({
      employeeId: employee._id,
      companyId: employee.companyId,
      requestType: "DOCUMENT",
      action: "DELETE",
      targetDocumentId: document._id,
      oldData: document.toObject(),
    });

    return res.status(201).json({
      success: true,
      message: "Document deletion request sent to HR.",
      requestId: request._id,
    });
  } catch (error) {
    console.error("Delete Employee Document Request Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to submit document deletion request.",
    });
  }
};

// =====================================================
// HR AUTHORIZATION
// Employee model has roleId reference.
// HR is identified through Role.roleName.
// =====================================================

const getAuthorizedHR = async (req) => {
  const employee = await Employee.findOne({
    _id: req.user.id,
    status: "active",
  }).populate("roleId", "roleName");

  if (!employee || !employee.roleId) {
    return null;
  }

  const roleName = employee.roleId.roleName
    ?.trim()
    .toLowerCase();

  if (!["hr", "head recruiter"].includes(roleName)) {
    return null;
  }

  return employee;
};

// =====================================================
// HR: GET PROFILE CHANGE REQUESTS
// =====================================================

export const getHRProfileChangeRequests = async (req, res) => {
  try {
    const hr = await getAuthorizedHR(req);

    if (!hr) {
      return res.status(403).json({
        success: false,
        message: "Only HR can view these requests.",
      });
    }

    const requests = await ProfileChangeRequest.find({
      companyId: hr.companyId,
      status: "Pending",
    })
      .select("-passwordHash")
      .populate("employeeId", "name empId email profilePic")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: requests.length,
      requests,
    });
  } catch (error) {
    console.error("Get HR Profile Change Requests Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch profile change requests",
    });
  }
};

// =====================================================
// HR: APPROVE PROFILE CHANGE REQUEST
// =====================================================

export const approveProfileChangeRequest = async (req, res) => {
  let activeFileToCleanup = null;
  let pendingFileToCleanup = null;
  let oldFileToDelete = null;
  let requestId = null;
  let employeeId = null;
  let session = null;
  let transactionCommitted = false;

  try {
    const hr = await getAuthorizedHR(req);

    if (!hr) {
      return res.status(403).json({
        success: false,
        message: "Only HR can approve requests.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.requestId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid request ID.",
      });
    }

    const request = await ProfileChangeRequest.findOneAndUpdate(
      {
        _id: req.params.requestId,
        companyId: hr.companyId,
        status: "Pending",
      },
      {
        $set: {
          status: "Processing",
        },
      },
      {
        new: true,
      }
    ).select("+passwordHash");

    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Pending request not found or already processed.",
      });
    }

    requestId = request._id;
    employeeId = request.employeeId;

    const employee = await Employee.findOne({
      _id: employeeId,
      companyId: hr.companyId,
    });

    if (!employee) {
      throw new Error("Employee not found in HR's company.");
    }

const validActions = {
  PROFILE_DETAILS: ["UPDATE"],
  PROFILE_PICTURE: ["UPDATE", "REMOVE"],
  DOCUMENT: ["ADD", "UPDATE", "DELETE"],
  PASSWORD: ["CHANGE"],
};

    if (
      !validActions[request.requestType]?.includes(request.action)
    ) {
      throw new Error("Invalid profile change request type or action.");
    }

    // Copy new upload before database transaction.
    if (
      request.requestType === "PROFILE_PICTURE" &&
      request.action === "UPDATE"
    ) {
      const pendingName = request.newData?.fileName;

      if (!pendingName) {
        throw new Error("New profile picture file is missing.");
      }

      activeFileToCleanup = await copyPendingFileToActive(
        employee._id,
        pendingName
      );

      pendingFileToCleanup = pendingName;
    }

    if (
      request.requestType === "DOCUMENT" &&
      ["ADD", "UPDATE"].includes(request.action)
    ) {
      const pendingName = request.newData?.fileName;

      if (!pendingName) {
        throw new Error("New document file is missing.");
      }

      activeFileToCleanup = await copyPendingFileToActive(
        employee._id,
        pendingName
      );

      pendingFileToCleanup = pendingName;
    }

    // MongoDB transaction.
    // This requires MongoDB replica set support.
    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const employeeToUpdate = await Employee.findOne({
        _id: employeeId,
        companyId: hr.companyId,
      }).session(session);

      if (!employeeToUpdate) {
        throw new Error("Employee not found.");
      }

      const requestToUpdate = await ProfileChangeRequest.findOne({
        _id: requestId,
        companyId: hr.companyId,
        status: "Processing",
      })
        .select("+passwordHash")
        .session(session);

      if (!requestToUpdate) {
        throw new Error("Request is no longer available for approval.");
      }

      // -----------------------------------------
// PROFILE DETAILS
// -----------------------------------------

if (requestToUpdate.requestType === "PROFILE_DETAILS") {
  const allowedFields = [
    "name",
    "phone",
    "presentAddress",
    "gender",
    "email",
  ];

  const newData = requestToUpdate.newData || {};

  const requestedFields = Object.keys(newData);

  if (requestedFields.length === 0) {
    throw new Error("No profile details found in this request.");
  }

  for (const field of requestedFields) {
    if (!allowedFields.includes(field)) {
      throw new Error(
        `Invalid profile field in request: ${field}`
      );
    }

    const value = newData[field];

    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`${field} cannot be empty`);
    }

    const normalizedValue =
      field === "email"
        ? value.trim().toLowerCase()
        : value.trim();

    if (
      field === "gender" &&
      !["Male", "Female", "Other"].includes(normalizedValue)
    ) {
      throw new Error("Invalid gender value.");
    }

    if (field === "email") {
      const existingEmail = await Employee.findOne({
        email: normalizedValue,
        _id: { $ne: employeeToUpdate._id },
      }).session(session);

      if (existingEmail) {
        throw new Error(
          "This email is already used by another employee."
        );
      }
    }

    employeeToUpdate[field] = normalizedValue;
  }
}

      // -----------------------------------------
      // PROFILE PICTURE
      // -----------------------------------------

      if (requestToUpdate.requestType === "PROFILE_PICTURE") {
        if (requestToUpdate.action === "REMOVE") {
          oldFileToDelete = employeeToUpdate.profilePic || null;
          employeeToUpdate.profilePic = "";
        }

        if (requestToUpdate.action === "UPDATE") {
          oldFileToDelete = employeeToUpdate.profilePic || null;
          employeeToUpdate.profilePic = activeFileToCleanup;
        }
      }

      // -----------------------------------------
      // DOCUMENT
      // -----------------------------------------

      if (requestToUpdate.requestType === "DOCUMENT") {
        if (requestToUpdate.action === "ADD") {
          employeeToUpdate.documents.push({
            documentName: requestToUpdate.newData.documentName,
            fileName: activeFileToCleanup,
            originalName: requestToUpdate.newData.originalName,
            fileType: requestToUpdate.newData.fileType,
            filePath: activeFileToCleanup,
            uploadedAt: new Date(),
          });
        }

        if (requestToUpdate.action === "UPDATE") {
          const oldDocument = employeeToUpdate.documents.id(
            requestToUpdate.targetDocumentId
          );

          if (!oldDocument) {
            throw new Error("Original document not found.");
          }

          oldFileToDelete =
            oldDocument.filePath || oldDocument.fileName;

          oldDocument.documentName =
            requestToUpdate.newData.documentName;

          oldDocument.fileName = activeFileToCleanup;
          oldDocument.originalName =
            requestToUpdate.newData.originalName;
          oldDocument.fileType =
            requestToUpdate.newData.fileType;
          oldDocument.filePath = activeFileToCleanup;
          oldDocument.uploadedAt = new Date();
        }

        if (requestToUpdate.action === "DELETE") {
          const oldDocument = employeeToUpdate.documents.id(
            requestToUpdate.targetDocumentId
          );

          if (!oldDocument) {
            throw new Error("Document to delete was not found.");
          }

          oldFileToDelete =
            oldDocument.filePath || oldDocument.fileName;

          oldDocument.deleteOne();
        }
      }

      // -----------------------------------------
      // PASSWORD
      // -----------------------------------------

      if (requestToUpdate.requestType === "PASSWORD") {
        if (!requestToUpdate.passwordHash) {
          throw new Error("Password change data is missing.");
        }

        // Password is already hashed.
        // Do not hash it again.
        employeeToUpdate.password = requestToUpdate.passwordHash;
      }

      await employeeToUpdate.save({ session });

      requestToUpdate.status = "Approved";
      requestToUpdate.reviewedBy = hr._id;
      requestToUpdate.reviewedAt = new Date();
      requestToUpdate.passwordHash = null;

      await requestToUpdate.save({ session });
    });

    transactionCommitted = true;

    // Delete old file only after database transaction succeeds.
    if (oldFileToDelete) {
      await deleteLocalFile(oldFileToDelete);
    }

    // Delete pending upload after successful approval.
    if (pendingFileToCleanup) {
      await removePendingFile(employeeId, pendingFileToCleanup);
    }

    return res.status(200).json({
      success: true,
      message: "Profile change request approved successfully.",
    });
  } catch (error) {
    console.error("Approve Profile Change Request Error:", error);

    // Do not delete the active file if transaction has committed.
    if (!transactionCommitted && activeFileToCleanup) {
      await deleteLocalFile(activeFileToCleanup);
    }

    if (!transactionCommitted && requestId) {
      await ProfileChangeRequest.updateOne(
        {
          _id: requestId,
          status: "Processing",
        },
        {
          $set: {
            status: "Pending",
          },
        }
      ).catch(console.error);
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to approve request",
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

// =====================================================
// HR: REJECT PROFILE CHANGE REQUEST
// =====================================================

export const rejectProfileChangeRequest = async (req, res) => {
  try {
    const hr = await getAuthorizedHR(req);

    if (!hr) {
      return res.status(403).json({
        success: false,
        message: "Only HR can reject requests.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.requestId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid request ID.",
      });
    }

    const request = await ProfileChangeRequest.findOneAndUpdate(
      {
        _id: req.params.requestId,
        companyId: hr.companyId,
        status: "Pending",
      },
      {
        $set: {
          status: "Rejected",
          reviewedBy: hr._id,
          reviewedAt: new Date(),
          rejectionReason:
            typeof req.body.rejectionReason === "string"
              ? req.body.rejectionReason.trim()
              : "",
          passwordHash: null,
        },
      },
      {
        new: true,
      }
    )
      .select("-passwordHash")
      .lean();

    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Pending request not found or already processed.",
      });
    }

    const pendingFileName = request.newData?.fileName;

    if (pendingFileName) {
      await removePendingFile(
        request.employeeId,
        pendingFileName
      );
    }

    return res.status(200).json({
      success: true,
      message: "Profile change request rejected successfully.",
      requestId: request._id,
    });
  } catch (error) {
    console.error("Reject Profile Change Request Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to reject request",
    });
  }
};

export const getMySubordinateEmployees = async (req, res) => {
  try {
    const { companyId, roleId } = req.user;

    const branchIds = [roleId.toString()];
    let i = 0;

    // Get all child roles recursively
    while (i < branchIds.length) {
      const children = await Role.find({
        companyId,
        parentRoleId: branchIds[i],
      }).select("_id");

      for (const child of children) {
        const childId = child._id.toString();

        if (!branchIds.includes(childId)) {
          branchIds.push(childId);
        }
      }

      i++;
    }

    // Exclude logged-in employee's own role
    const subordinateRoleIds = branchIds.slice(1);

    const employees = await Employee.find({
      companyId,
      roleId: { $in: subordinateRoleIds },
      status: "active",
    }).select("_id empId name email roleId");

    return res.status(200).json({
      success: true,
      employees,
    });
  } catch (error) {
    console.error("Get Subordinate Employees Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch subordinate employees.",
      error: error.message,
    });
  }
};