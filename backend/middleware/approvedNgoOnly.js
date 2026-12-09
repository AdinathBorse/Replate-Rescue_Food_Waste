const approvedNgoOnly = (req, res, next) => {
    if (
        !req.user
        || req.user.role !== "ngo"
        || req.user.accountStatus !== "active"
        || req.user.ngoVerificationStatus !== "approved"
    ) {
        return res.status(403).json({
            success: false,
            message: "An active, verified NGO account is required",
        });
    }

    return next();
};

export default approvedNgoOnly;
