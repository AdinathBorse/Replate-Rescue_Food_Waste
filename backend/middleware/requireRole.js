const requireRole = (...allowedRoles) => (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({ success: false, message: "Insufficient permissions" });
    }
    next();
};

export const customerOnly = requireRole("user");
export const restaurantOnly = requireRole("restaurant");
export const ngoOnly = requireRole("ngo");

export const platformAdminOnly = (req, res, next) => {
    if (
        !req.user
        || req.user.role !== "admin"
        || req.user.platformAdminApproved !== true
    ) {
        return res.status(403).json({ success: false, message: "Platform administrators only" });
    }
    next();
};

export default requireRole;
