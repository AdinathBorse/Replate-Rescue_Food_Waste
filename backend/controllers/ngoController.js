import userModel from "../models/userModel.js";

const getNgoVerificationStatus = async (req, res) => {
    try {
        const ngo = await userModel.findOne({
            _id: req.user.userId,
            role: "ngo",
        }).select("ngoVerificationStatus ngoRejectionReason ngoReviewedAt");
        if (!ngo) {
            return res.status(404).json({ success: false, message: "NGO account not found" });
        }

        return res.json({
            success: true,
            data: {
                status: ngo.ngoVerificationStatus ?? "pending",
                rejectionReason: ngo.ngoRejectionReason ?? null,
                reviewedAt: ngo.ngoReviewedAt ?? null,
            },
        });
    } catch (error) {
        console.error("Could not load NGO verification status:", error.name);
        return res.status(500).json({ success: false, message: "Could not load NGO verification status" });
    }
};

export { getNgoVerificationStatus };
