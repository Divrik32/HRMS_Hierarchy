
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import SuperAdmin from "../models/SuperAdmin.js";

// =========================================
// SUPER ADMIN + COMPANY ADMIN AUTHENTICATION
// =========================================

const superAdminCompanyAuth = async (req, res, next) => {
  try {
    const superAdminToken = req.cookies?.superAdminToken;
    const companyToken = req.cookies?.companyToken;

    // =========================================
    // SUPER ADMIN / COMPANY ADMIN TOKEN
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
      !["superadmin", "admin"].includes(decodedSuperAdmin?.role) ||
      !mongoose.Types.ObjectId.isValid(decodedSuperAdmin.id)
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication.",
      });
    }

    // =========================================
    // VERIFY ACCOUNT FROM DATABASE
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
    // COMPANY ADMIN AUTHENTICATION
    // =========================================

    if (account.role === "admin") {
      if (!account.companyId) {
        return res.status(403).json({
          success: false,
          message: "No company is assigned to this Admin account.",
        });
      }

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
        !mongoose.Types.ObjectId.isValid(decodedCompany.id) ||
        decodedCompany.id !== account.companyId.toString()
      ) {
        return res.status(401).json({
          success: false,
          message: "Invalid company authentication.",
        });
      }

      req.companyId = account.companyId.toString();
    }

    // =========================================
    // SET AUTHENTICATED USER
    // =========================================

    req.user = {
      id: account._id.toString(),
      superAdminId: account.superAdminId,
      name: account.name,
      email: account.email,
      role: account.role,
      ...(account.role === "admin" && {
        companyId: account.companyId.toString(),
      }),
    };

    return next();

  } catch (error) {
    console.error("Super Admin + Company Admin Auth Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error during authentication.",
    });
  }
};

export default superAdminCompanyAuth;
