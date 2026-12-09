import mongoose from "mongoose";
import userModel from "../models/userModel.js";

const restaurantFields = [
    "name",
    "email",
    "role",
    "accountStatus",
    "restaurantApprovalStatus",
    "restaurantRejectionReason",
    "restaurantReviewedBy",
    "restaurantReviewedAt",
    "profileImage",
    "createdAt",
].join(" ");

const createRestaurantApprovalHandlers = (userStore) => {
    const listRestaurants = async (req, res) => {
        const status = req.query.status ?? "pending";
        if (!["pending", "approved", "rejected"].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid restaurant approval status" });
        }

        const filter = { role: "restaurant" };
        if (status === "pending") {
            filter.$or = [
                { restaurantApprovalStatus: "pending" },
                { restaurantApprovalStatus: { $exists: false } },
            ];
        } else {
            filter.restaurantApprovalStatus = status;
        }

        try {
            const restaurants = await userStore.find(filter).select(restaurantFields).sort({ createdAt: -1 });
            return res.json({ success: true, data: restaurants });
        } catch (error) {
            console.error("Could not list restaurants for review:", error.name);
            return res.status(500).json({ success: false, message: "Could not list restaurants" });
        }
    };

    const getRestaurant = async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.restaurantId)) {
            return res.status(400).json({ success: false, message: "Invalid restaurant ID" });
        }

        try {
            const restaurant = await userStore.findOne({
                _id: req.params.restaurantId,
                role: "restaurant",
            }).select(restaurantFields);
            if (!restaurant) {
                return res.status(404).json({ success: false, message: "Restaurant not found" });
            }
            return res.json({ success: true, data: restaurant });
        } catch (error) {
            console.error("Could not load restaurant for review:", error.name);
            return res.status(500).json({ success: false, message: "Could not load restaurant" });
        }
    };

    const approveRestaurant = async (req, res) => {
        const { restaurantId } = req.params;
        if (!mongoose.isValidObjectId(restaurantId)) {
            return res.status(400).json({ success: false, message: "Invalid restaurant ID" });
        }
        if (restaurantId === req.user.userId) {
            return res.status(403).json({ success: false, message: "You cannot approve your own account" });
        }

        try {
            const restaurant = await userStore.findOneAndUpdate(
                { _id: restaurantId, role: "restaurant" },
                {
                    $set: {
                        restaurantApprovalStatus: "approved",
                        restaurantReviewedBy: req.user.userId,
                        restaurantReviewedAt: new Date(),
                    },
                    $unset: { restaurantRejectionReason: "" },
                },
                { new: true, runValidators: true, projection: restaurantFields }
            );
            if (!restaurant) {
                return res.status(404).json({ success: false, message: "Restaurant not found" });
            }
            return res.json({ success: true, data: restaurant });
        } catch (error) {
            console.error("Could not approve restaurant:", error.name);
            return res.status(500).json({ success: false, message: "Could not approve restaurant" });
        }
    };

    const rejectRestaurant = async (req, res) => {
        const { restaurantId } = req.params;
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        if (!mongoose.isValidObjectId(restaurantId)) {
            return res.status(400).json({ success: false, message: "Invalid restaurant ID" });
        }
        if (restaurantId === req.user.userId) {
            return res.status(403).json({ success: false, message: "You cannot reject your own account" });
        }
        if (!reason || reason.length > 1000) {
            return res.status(400).json({
                success: false,
                message: "A rejection reason of 1 to 1000 characters is required",
            });
        }

        try {
            const restaurant = await userStore.findOneAndUpdate(
                { _id: restaurantId, role: "restaurant" },
                {
                    $set: {
                        restaurantApprovalStatus: "rejected",
                        restaurantRejectionReason: reason,
                        restaurantReviewedBy: req.user.userId,
                        restaurantReviewedAt: new Date(),
                    },
                },
                { new: true, runValidators: true, projection: restaurantFields }
            );
            if (!restaurant) {
                return res.status(404).json({ success: false, message: "Restaurant not found" });
            }
            return res.json({ success: true, data: restaurant });
        } catch (error) {
            console.error("Could not reject restaurant:", error.name);
            return res.status(500).json({ success: false, message: "Could not reject restaurant" });
        }
    };

    return { listRestaurants, getRestaurant, approveRestaurant, rejectRestaurant };
};

const handlers = createRestaurantApprovalHandlers(userModel);

export const {
    listRestaurants,
    getRestaurant,
    approveRestaurant,
    rejectRestaurant,
} = handlers;
export { createRestaurantApprovalHandlers };
