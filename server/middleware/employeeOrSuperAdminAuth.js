
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Employee from "../models/Employee.js";
import SuperAdmin from "../models/SuperAdmin.js";

const employeeOrSuperAdminAuth = async (req, res, next) => {
  try {
    const superAdminToken = req.cookies?.superAdminToken;
    const companyToken = req.cookies?.companyToken;
    const employeeToken = req.cookies?.employeeToken;

    // =========================================
    // 1. ADMIN / SUPER ADMIN AUTHENTICATION
    // =========================================
    if (superAdminToken) {
      let decodedUser;

      try {
        decodedUser = jwt.verify(
          superAdminToken,
          process.env.JWT_SECRET
        );
      } catch {
        return res.status(401).json({
          success: false,
          message: "Admin session is invalid or expired.",
        });
      }

      const role = decodedUser?.role;

      if (
        !["superadmin", "admin"].includes(role) ||
        !mongoose.Types.ObjectId.isValid(decodedUser.id)
      ) {
        return res.status(401).json({
          success: false,
          message: "Invalid Admin authentication.",
        });
      }

      const admin = await SuperAdmin.findById(
        decodedUser.id
      ).select("_id superAdminId name email role companyId");

      if (!admin || admin.role !== role) {
        return res.status(401).json({
          success: false,
          message: "Admin account not found or role mismatch.",
        });
      }

      if (!companyToken) {
        return res.status(401).json({
          success: false,
          message: "Please select a company to access its workspace.",
        });
      }

      let decodedCompany;

      try {
        decodedCompany = jwt.verify(
          companyToken,
          process.env.JWT_SECRET
        );
      } catch {
        return res.status(401).json({
          success: false,
          message: "Company session is invalid or expired.",
        });
      }

      if (
        decodedCompany?.role !== "company" ||
        !mongoose.Types.ObjectId.isValid(decodedCompany.id)
      ) {
        return res.status(401).json({
          success: false,
          message: "Invalid company authentication.",
        });
      }

      // Admin can access only their assigned company.
      if (
        role === "admin" &&
        String(admin.companyId) !== String(decodedCompany.id)
      ) {
        return res.status(403).json({
          success: false,
          message: "You are not authorized to access this company.",
        });
      }

      req.user = {
        id: admin._id.toString(),
        superAdminId: admin.superAdminId,
        name: admin.name,
        email: admin.email,
        role,
        companyId: decodedCompany.id.toString(),
      };

      req.companyId = decodedCompany.id.toString();

      return next();
    }

    // =========================================
    // 2. EMPLOYEE AUTHENTICATION
    // =========================================
    if (employeeToken) {
      let decodedEmployee;

      try {
        decodedEmployee = jwt.verify(
          employeeToken,
          process.env.JWT_SECRET
        );
      } catch {
        return res.status(401).json({
          success: false,
          message: "Employee session is invalid or expired.",
        });
      }

      if (
        decodedEmployee?.role !== "employee" ||
        !mongoose.Types.ObjectId.isValid(decodedEmployee.id)
      ) {
        return res.status(401).json({
          success: false,
          message: "Invalid employee authentication.",
        });
      }

      const employee = await Employee.findOne({
        _id: decodedEmployee.id,
        status: "active",
      }).select(
        "_id empId name email companyId departmentId roleId status"
      );

      if (!employee) {
        return res.status(401).json({
          success: false,
          message: "Active employee account not found.",
        });
      }

      if (
        !employee.companyId ||
        !employee.departmentId ||
        !employee.roleId
      ) {
        return res.status(403).json({
          success: false,
          message:
            "Employee company, department, or role information is missing.",
        });
      }

      req.user = {
        id: employee._id.toString(),
        empId: employee.empId,
        name: employee.name,
        email: employee.email,
        companyId: employee.companyId.toString(),
        departmentId: employee.departmentId.toString(),
        roleId: employee.roleId.toString(),
        status: employee.status,
        role: "employee",
      };

      return next();
    }

    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });

  } catch (error) {
    console.error("Employee or Admin Auth Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error during authentication.",
    });
  }
};

export default employeeOrSuperAdminAuth;