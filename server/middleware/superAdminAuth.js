
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import SuperAdmin from "../models/SuperAdmin.js";
import Company from "../models/Company.js";

const superAdminAuth = async (req, res, next) => {
  try {
    // Get Super Admin / Company Admin token
    const token = req.cookies?.superAdminToken;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Access denied. Please login.",
      });
    }

    // Verify JWT
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Allow both Super Admin and Company Admin
    if (
      !decoded.id ||
      !["superadmin", "admin"].includes(decoded.role)
    ) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Invalid account role.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(decoded.id)) {
      return res.status(401).json({
        success: false,
        message: "Invalid account information.",
      });
    }

    // Verify account from database
    const account = await SuperAdmin.findById(decoded.id).select(
      "_id superAdminId name email role companyId"
    );

    if (!account) {
      return res.status(401).json({
        success: false,
        message: "Account not found. Please login again.",
      });
    }

    // Verify JWT role against database role
    if (account.role !== decoded.role) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Account role mismatch.",
      });
    }

    // =========================================
    // COMPANY ADMIN VALIDATION
    // =========================================

    if (account.role === "admin") {
      if (!account.companyId) {
        return res.status(403).json({
          success: false,
          message: "No company is assigned to this Admin account.",
        });
      }

      // Verify company token
      const companyToken = req.cookies?.companyToken;

      if (!companyToken) {
        return res.status(401).json({
          success: false,
          message: "Company authentication required.",
        });
      }

      const decodedCompany = jwt.verify(
        companyToken,
        process.env.JWT_SECRET
      );

      if (
        decodedCompany.role !== "company" ||
        !decodedCompany.id ||
        !mongoose.Types.ObjectId.isValid(decodedCompany.id)
      ) {
        return res.status(403).json({
          success: false,
          message: "Invalid company authentication.",
        });
      }

      // Ensure company token belongs to assigned company
      if (
        decodedCompany.id !== account.companyId.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: "Access denied. Company mismatch.",
        });
      }

      // Attach company ID
      req.companyId = account.companyId.toString();
    }

    // =========================================
    // ATTACH AUTHENTICATED USER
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

    next();

  } catch (error) {
    if (
      error.name === "TokenExpiredError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Session expired. Please login again.",
      });
    }

    if (
      error.name === "JsonWebTokenError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
    }

    console.error("Super Admin Auth Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error during authentication.",
    });
  }
};

export default superAdminAuth;
