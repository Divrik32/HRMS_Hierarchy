
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import SuperAdmin from "../models/SuperAdmin.js";
import Company from "../models/Company.js";

// =========================================
// SUPER ADMIN + COMPANY ADMIN AUTHENTICATION
// =========================================

const superAdminCompanyAuth = async (req, res, next) => {
  try {
    const superAdminToken = req.cookies?.superAdminToken;
    const companyToken = req.cookies?.companyToken;

    // =========================================
    // 1. VERIFY SUPER ADMIN / ADMIN TOKEN
    // =========================================

    if (!superAdminToken) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    let decodedSuperAdmin;

    try {
      decodedSuperAdmin = jwt.verify(
        superAdminToken,
        process.env.JWT_SECRET
      );
    } catch {
      return res.status(401).json({
        success: false,
        message: "Session is invalid or expired.",
      });
    }

    if (
      !decodedSuperAdmin?.id ||
      !["superadmin", "admin"].includes(decodedSuperAdmin.role) ||
      !mongoose.Types.ObjectId.isValid(decodedSuperAdmin.id)
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication.",
      });
    }

    // =========================================
    // 2. VERIFY ACCOUNT FROM DATABASE
    // =========================================

    const account = await SuperAdmin.findById(
      decodedSuperAdmin.id
    ).select("_id superAdminId name email role companyId");

    if (!account || account.role !== decodedSuperAdmin.role) {
      return res.status(401).json({
        success: false,
        message: "Account authentication failed.",
      });
    }

    // =========================================
    // 3. VERIFY COMPANY TOKEN
    // BOTH SUPER ADMIN AND ADMIN
    // =========================================

    if (!companyToken) {
      return res.status(401).json({
        success: false,
        message: "Company authentication required.",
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
      !decodedCompany?.id ||
      !mongoose.Types.ObjectId.isValid(decodedCompany.id)
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid company authentication.",
      });
    }

    // =========================================
    // 4. COMPANY ID VALIDATION
    // =========================================

    const selectedCompanyId = decodedCompany.id.toString();

    // Company Admin can access only assigned company
    if (account.role === "admin") {
      if (!account.companyId) {
        return res.status(403).json({
          success: false,
          message: "No company is assigned to this Admin account.",
        });
      }

      if (
        selectedCompanyId !== account.companyId.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: "Access denied. Company mismatch.",
        });
      }
    }

    // Verify selected company exists and is active
    const company = await Company.findById(
      selectedCompanyId
    ).select("_id companyName status");

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Selected company not found.",
      });
    }

    if (company.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Selected company is inactive.",
      });
    }

    // =========================================
    // 5. ATTACH COMPANY CONTEXT
    // BOTH SUPER ADMIN AND ADMIN
    // =========================================

    req.companyId = company._id.toString();

    // =========================================
    // 6. ATTACH AUTHENTICATED USER
    // =========================================

    req.user = {
      id: account._id.toString(),
      superAdminId: account.superAdminId,
      name: account.name,
      email: account.email,
      role: account.role,
      companyId: company._id.toString(),
    };

    return next();

  } catch (error) {
    console.error(
      "Super Admin + Company Admin Auth Error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Internal server error during authentication.",
    });
  }
};

export default superAdminCompanyAuth;
