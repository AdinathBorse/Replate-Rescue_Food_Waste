import express from "express";
import authMiddleware from "../middleware/auth.js";
import { platformAdminOnly } from "../middleware/requireRole.js";
import {
    approveRestaurant,
    getRestaurant,
    listRestaurants,
    rejectRestaurant,
} from "../controllers/restaurantApprovalController.js";
import {
    getDashboardStats,
    listAccounts,
    listDonations,
    updateAccountStatus,
} from "../controllers/platformAdminController.js";

const platformAdminRouter = express.Router();

platformAdminRouter.use(authMiddleware, platformAdminOnly);
platformAdminRouter.get("/restaurants", listRestaurants);
platformAdminRouter.get("/restaurants/:restaurantId", getRestaurant);
platformAdminRouter.patch("/restaurants/:restaurantId/approve", approveRestaurant);
platformAdminRouter.patch("/restaurants/:restaurantId/reject", rejectRestaurant);
platformAdminRouter.get("/dashboard/stats", getDashboardStats);
platformAdminRouter.get("/accounts", listAccounts);
platformAdminRouter.patch("/accounts/:accountId/status", updateAccountStatus);
platformAdminRouter.get("/donations", listDonations);

export default platformAdminRouter;
