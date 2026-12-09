import mongoose from "mongoose";

const donationSchema = new mongoose.Schema({
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    foodName: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 2000 },
    category: { type: String, trim: true, maxlength: 100 },
    quantity: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator: (quantity) => Number.isFinite(quantity) && quantity > 0,
            message: "Quantity must be a positive number",
        },
    },
    unit: { type: String, required: true, trim: true, maxlength: 50 },
    dietaryType: {
        type: String,
        enum: ["vegetarian", "non-vegetarian", "vegan", "other"],
        default: "other",
    },
    allergens: [{ type: String, trim: true, maxlength: 100 }],
    preparedAt: { type: Date, required: true },
    useBy: { type: Date, required: true },
    pickupStart: { type: Date, required: true },
    pickupEnd: { type: Date, required: true },
    pickupAddress: { type: String, required: true, trim: true, maxlength: 500, select: false },
    storageInstructions: { type: String, trim: true, maxlength: 1000 },
    image: { type: String, trim: true, maxlength: 500 },
    status: {
        type: String,
        enum: ["available", "reserved", "handed_over", "completed", "expired", "cancelled"],
        default: "available",
    },
    claimedByNgoId: { type: mongoose.Schema.Types.ObjectId, ref: "user", default: null },
    claimedAt: { type: Date },
    handedOverAt: { type: Date },
    completedAt: { type: Date },
}, { timestamps: true });

donationSchema.index({ restaurantId: 1, status: 1, createdAt: -1 });
donationSchema.index({ status: 1, category: 1, useBy: 1, pickupEnd: 1 });
donationSchema.index({ claimedByNgoId: 1, status: 1, createdAt: -1 });

const donationModel = mongoose.models.donation || mongoose.model("donation", donationSchema);

export default donationModel;
