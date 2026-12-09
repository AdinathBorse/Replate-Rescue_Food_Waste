import express from "express";
import authMiddleware from "../middleware/auth.js";
import { restaurantOnly, ngoOnly, platformAdminOnly } from "../middleware/requireRole.js";
import approvedRestaurantOnly from "../middleware/approvedRestaurantOnly.js";
import approvedNgoOnly from "../middleware/approvedNgoOnly.js";
import {
    cancelDonation,
    claimDonation,
    confirmHandover,
    confirmReceipt,
    createDonation,
    getDonation,
    listAvailableDonations,
    listNgoClaims,
    listMyDonations,
} from "../controllers/donationController.js";

const donationRouter = express.Router();

donationRouter.post("/", authMiddleware, restaurantOnly, approvedRestaurantOnly, createDonation);
donationRouter.get("/my", authMiddleware, restaurantOnly, listMyDonations);
donationRouter.patch("/:id/cancel", authMiddleware, restaurantOnly, cancelDonation);
donationRouter.patch("/:id/handover", authMiddleware, restaurantOnly, confirmHandover);
donationRouter.get("/available", authMiddleware, ngoOnly, approvedNgoOnly, listAvailableDonations);
donationRouter.get("/ngo/my-claims", authMiddleware, ngoOnly, approvedNgoOnly, listNgoClaims);
donationRouter.post("/:id/claim", authMiddleware, ngoOnly, approvedNgoOnly, claimDonation);
donationRouter.patch("/:id/received", authMiddleware, ngoOnly, confirmReceipt);
donationRouter.get("/:id", authMiddleware, (req, res, next) => {
    if (req.user?.role === "admin") {
        return platformAdminOnly(req, res, next);
    }
    if (req.user?.role === "ngo") {
        return approvedNgoOnly(req, res, next);
    }
    return next();
}, getDonation);

export default donationRouter;
