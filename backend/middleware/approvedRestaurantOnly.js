const approvedRestaurantOnly = (req, res, next) => {
    if (
        !req.user
        || req.user.role !== "restaurant"
        || req.user.accountStatus !== "active"
        || req.user.restaurantApprovalStatus !== "approved"
    ) {
        return res.status(403).json({
            success: false,
            message: "An active, approved restaurant account is required",
        });
    }

    return next();
};

export default approvedRestaurantOnly;
