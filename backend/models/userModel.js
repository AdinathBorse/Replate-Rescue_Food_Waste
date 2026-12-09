import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    cartData: { type: Object, default: {} },
    role: { type: String, enum: ["user", "restaurant", "ngo", "admin"], default: "user" },
    accountStatus: { type: String, enum: ["active", "suspended", "blocked"], default: "active" },
    accountStatusUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    accountStatusUpdatedAt: { type: Date },
    platformAdminApproved: { type: Boolean, default: false },
    restaurantApprovalStatus: { type: String, enum: ["pending", "approved", "rejected"] },
    restaurantRejectionReason: { type: String, maxlength: 1000 },
    restaurantReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    restaurantReviewedAt: { type: Date },
    ngoVerificationStatus: { type: String, enum: ["pending", "approved", "rejected"] },
    ngoRejectionReason: { type: String, maxlength: 1000 },
    ngoReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    ngoReviewedAt: { type: Date },
    profileImage: { type: String, default: "" },

},{minimize: false});

const userModel = mongoose.models.user || mongoose.model('user', userSchema);

export default userModel;