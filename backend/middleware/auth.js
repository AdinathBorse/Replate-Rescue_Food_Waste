import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import userModel from "../models/userModel.js";

const authMiddleware = async (req, res, next) => {
    const { token } = req.headers;

    if (!token) {
        return res.status(401).json({ success: false, message: "Not Authorized. Login Again" });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({ success: false, message: "Invalid or expired token" });
    }

    if (
        !decoded
        || typeof decoded.id !== "string"
        || !mongoose.isValidObjectId(decoded.id)
    ) {
        return res.status(401).json({ success: false, message: "Invalid or expired token" });
    }

    try {
        const user = await userModel.findById(decoded.id).select(
            "_id role accountStatus platformAdminApproved restaurantApprovalStatus ngoVerificationStatus"
        );
        if (!user) {
            return res.status(401).json({ success: false, message: "Account not found" });
        }

        const role = user.role ?? "user";
        if (!["user", "restaurant", "ngo", "admin"].includes(role)) {
            return res.status(403).json({ success: false, message: "Account role is not authorized" });
        }
        if ((user.accountStatus ?? "active") !== "active") {
            return res.status(403).json({ success: false, message: "Account is blocked or suspended" });
        }

        req.user = {
            userId: user._id.toString(),
            role,
            accountStatus: user.accountStatus ?? "active",
            platformAdminApproved: user.platformAdminApproved === true,
            restaurantApprovalStatus: user.restaurantApprovalStatus,
            ngoVerificationStatus: user.ngoVerificationStatus,
        };
        return next();
    } catch (error) {
        console.error("Authentication lookup failed:", error.name);
        return res.status(503).json({ success: false, message: "Authentication could not be verified" });
    }
};

export default authMiddleware;
