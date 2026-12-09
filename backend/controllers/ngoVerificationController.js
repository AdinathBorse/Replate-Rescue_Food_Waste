import mongoose from "mongoose";
import userModel from "../models/userModel.js";

const ngoFields = [
    "name",
    "email",
    "role",
    "accountStatus",
    "ngoVerificationStatus",
    "ngoRejectionReason",
    "ngoReviewedBy",
    "ngoReviewedAt",
].join(" ");

const createNgoVerificationHandlers = (userStore) => {
    const listNgos = async (req, res) => {
        const status = req.query.status ?? "pending";
        if (!["pending", "approved", "rejected"].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid NGO verification status" });
        }

        const filter = { role: "ngo" };
        if (status === "pending") {
            filter.$or = [
                { ngoVerificationStatus: "pending" },
                { ngoVerificationStatus: { $exists: false } },
            ];
        } else {
            filter.ngoVerificationStatus = status;
        }

        try {
            const ngos = await userStore.find(filter).select(ngoFields).sort({ _id: -1 });
            return res.json({ success: true, data: ngos });
        } catch (error) {
            console.error("Could not list NGO applications:", error.name);
            return res.status(500).json({ success: false, message: "Could not list NGO applications" });
        }
    };

    const getNgo = async (req, res) => {
        if (!mongoose.isValidObjectId(req.params.ngoId)) {
            return res.status(400).json({ success: false, message: "Invalid NGO ID" });
        }

        try {
            const ngo = await userStore.findOne({
                _id: req.params.ngoId,
                role: "ngo",
            }).select(ngoFields);
            if (!ngo) {
                return res.status(404).json({ success: false, message: "NGO application not found" });
            }
            return res.json({ success: true, data: ngo });
        } catch (error) {
            console.error("Could not load NGO application:", error.name);
            return res.status(500).json({ success: false, message: "Could not load NGO application" });
        }
    };

    const approveNgo = async (req, res) => {
        const { ngoId } = req.params;
        if (!mongoose.isValidObjectId(ngoId)) {
            return res.status(400).json({ success: false, message: "Invalid NGO ID" });
        }
        if (ngoId === req.user.userId) {
            return res.status(403).json({ success: false, message: "You cannot approve your own account" });
        }

        try {
            const ngo = await userStore.findOneAndUpdate(
                { _id: ngoId, role: "ngo" },
                {
                    $set: {
                        ngoVerificationStatus: "approved",
                        ngoReviewedBy: req.user.userId,
                        ngoReviewedAt: new Date(),
                    },
                    $unset: { ngoRejectionReason: "" },
                },
                { new: true, runValidators: true, projection: ngoFields }
            );
            if (!ngo) {
                return res.status(404).json({ success: false, message: "NGO application not found" });
            }
            return res.json({ success: true, data: ngo });
        } catch (error) {
            console.error("Could not approve NGO application:", error.name);
            return res.status(500).json({ success: false, message: "Could not approve NGO application" });
        }
    };

    const rejectNgo = async (req, res) => {
        const { ngoId } = req.params;
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        if (!mongoose.isValidObjectId(ngoId)) {
            return res.status(400).json({ success: false, message: "Invalid NGO ID" });
        }
        if (ngoId === req.user.userId) {
            return res.status(403).json({ success: false, message: "You cannot reject your own account" });
        }
        if (!reason || reason.length > 1000) {
            return res.status(400).json({
                success: false,
                message: "A rejection reason of 1 to 1000 characters is required",
            });
        }

        try {
            const ngo = await userStore.findOneAndUpdate(
                { _id: ngoId, role: "ngo" },
                {
                    $set: {
                        ngoVerificationStatus: "rejected",
                        ngoRejectionReason: reason,
                        ngoReviewedBy: req.user.userId,
                        ngoReviewedAt: new Date(),
                    },
                },
                { new: true, runValidators: true, projection: ngoFields }
            );
            if (!ngo) {
                return res.status(404).json({ success: false, message: "NGO application not found" });
            }
            return res.json({ success: true, data: ngo });
        } catch (error) {
            console.error("Could not reject NGO application:", error.name);
            return res.status(500).json({ success: false, message: "Could not reject NGO application" });
        }
    };

    return { listNgos, getNgo, approveNgo, rejectNgo };
};

const handlers = createNgoVerificationHandlers(userModel);

export const {
    listNgos,
    getNgo,
    approveNgo,
    rejectNgo,
} = handlers;
export { createNgoVerificationHandlers };
