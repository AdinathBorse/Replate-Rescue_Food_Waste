import mongoose from "mongoose";
import donationModel from "../models/donationModel.js";

const dietaryTypes = ["vegetarian", "non-vegetarian", "vegan", "other"];
const availableFields = [
    "foodName",
    "description",
    "category",
    "quantity",
    "unit",
    "dietaryType",
    "allergens",
    "preparedAt",
    "useBy",
    "pickupStart",
    "pickupEnd",
    "storageInstructions",
    "image",
    "status",
    "createdAt",
    "updatedAt",
].join(" ");

const parseDate = (value) => {
    if (typeof value !== "string" || !value.trim()) return null;
    const datePart = value.slice(0, 10);
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const isDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
    const calendarDate = new Date(`${datePart}T00:00:00.000Z`);
    if (
        (!isDateOnly && !isDateTime)
        || !Number.isFinite(calendarDate.getTime())
        || calendarDate.toISOString().slice(0, 10) !== datePart
    ) {
        return null;
    }

    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? new Date(timestamp) : null;
};

const optionalText = (body, key, maxLength) => {
    if (body[key] === undefined || body[key] === null) return { value: undefined };
    if (typeof body[key] !== "string") return { error: `${key} must be a string` };
    const value = body[key].trim();
    if (value.length > maxLength) return { error: `${key} cannot exceed ${maxLength} characters` };
    return { value: value || undefined };
};

const validateDonationInput = (body, now) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Donation details are required" };
    }

    const foodName = optionalText(body, "foodName", 150);
    const unit = optionalText(body, "unit", 50);
    const pickupAddress = optionalText(body, "pickupAddress", 500);
    for (const result of [foodName, unit, pickupAddress]) {
        if (result.error) return { error: result.error };
    }
    if (!foodName.value || !unit.value || !pickupAddress.value) {
        return { error: "Food name, quantity unit, and pickup address are required" };
    }

    if (
        (typeof body.quantity !== "number" && typeof body.quantity !== "string")
        || (typeof body.quantity === "string" && !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(body.quantity.trim()))
    ) {
        return { error: "Quantity must be a positive number" };
    }
    const quantity = Number(body.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
        return { error: "Quantity must be a positive number" };
    }

    const dates = {};
    for (const field of ["preparedAt", "useBy", "pickupStart", "pickupEnd"]) {
        dates[field] = parseDate(body[field]);
        if (!dates[field]) return { error: `${field} must be a valid ISO date or datetime` };
    }
    if (dates.preparedAt > now) {
        return { error: "preparedAt cannot be in the future" };
    }
    if (dates.useBy <= now || dates.useBy <= dates.preparedAt) {
        return { error: "Food must not be expired and useBy must follow preparedAt" };
    }
    if (dates.pickupEnd <= dates.pickupStart || dates.pickupEnd <= now) {
        return { error: "pickupEnd must follow pickupStart and be in the future" };
    }
    if (dates.pickupEnd > dates.useBy) {
        return { error: "The pickup window must end by useBy" };
    }

    const textFields = {};
    for (const [field, maxLength] of [
        ["description", 2000],
        ["category", 100],
        ["storageInstructions", 1000],
        ["image", 500],
    ]) {
        const result = optionalText(body, field, maxLength);
        if (result.error) return { error: result.error };
        textFields[field] = result.value;
    }

    const dietaryType = body.dietaryType ?? "other";
    if (typeof dietaryType !== "string" || !dietaryTypes.includes(dietaryType)) {
        return { error: "dietaryType must be vegetarian, non-vegetarian, vegan, or other" };
    }
    if (
        body.allergens !== undefined
        && (!Array.isArray(body.allergens) || body.allergens.some((allergen) => typeof allergen !== "string"))
    ) {
        return { error: "allergens must be an array of strings" };
    }
    const allergens = (body.allergens || []).map((allergen) => allergen.trim()).filter(Boolean);
    if (allergens.some((allergen) => allergen.length > 100)) {
        return { error: "Each allergen cannot exceed 100 characters" };
    }

    return {
        value: {
            foodName: foodName.value,
            quantity,
            unit: unit.value,
            pickupAddress: pickupAddress.value,
            ...textFields,
            dietaryType,
            allergens,
            ...dates,
        },
    };
};

const isValidId = (id) => typeof id === "string" && mongoose.isObjectIdOrHexString(id);
const sameId = (left, right) => left?.toString() === right?.toString();
const toPlainObject = (document) => (
    typeof document.toObject === "function" ? document.toObject() : { ...document }
);

const createDonationHandlers = (donationStore, nowProvider = () => new Date()) => {
    const expirePastDonations = (now, donationId) => donationStore.updateMany(
        {
            ...(donationId ? { _id: donationId } : {}),
            status: { $in: ["available", "reserved"] },
            $or: [
                { useBy: { $lte: now } },
                { pickupEnd: { $lte: now } },
            ],
        },
        { $set: { status: "expired" } }
    );

    const createDonation = async (req, res) => {
        const now = nowProvider();
        const validation = validateDonationInput(req.body, now);
        if (validation.error) {
            return res.status(400).json({ success: false, message: validation.error });
        }

        try {
            const donation = await donationStore.create({
                ...validation.value,
                restaurantId: req.user.userId,
                status: "available",
            });
            return res.status(201).json({ success: true, data: donation });
        } catch (error) {
            if (error.name === "ValidationError" || error.name === "CastError") {
                return res.status(400).json({ success: false, message: "Invalid donation details" });
            }
            console.error("Could not create donation:", error.name);
            return res.status(500).json({ success: false, message: "Could not create donation" });
        }
    };

    const listMyDonations = async (req, res) => {
        try {
            const donations = await donationStore.find({ restaurantId: req.user.userId })
                .select("+pickupAddress")
                .sort({ createdAt: -1 });
            return res.json({ success: true, data: donations });
        } catch (error) {
            console.error("Could not list restaurant donations:", error.name);
            return res.status(500).json({ success: false, message: "Could not list donations" });
        }
    };

    const listNgoClaims = async (req, res) => {
        try {
            const donations = await donationStore.find({ claimedByNgoId: req.user.userId })
                .select("_id restaurantId foodName description category quantity unit dietaryType allergens preparedAt useBy pickupStart pickupEnd storageInstructions image status claimedAt handedOverAt completedAt +pickupAddress")
                .populate({ path: "restaurantId", select: "name" })
                .sort({ claimedAt: -1 });
            return res.json({ success: true, data: donations });
        } catch (error) {
            console.error("Could not list NGO claims:", error.name);
            return res.status(500).json({ success: false, message: "Could not list claimed donations" });
        }
    };

    const listAvailableDonations = async (req, res) => {
        const page = req.query?.page === undefined ? 1 : Number(req.query.page);
        const limit = req.query?.limit === undefined ? 20 : Number(req.query.limit);
        if (
            !Number.isInteger(page) || page < 1
            || !Number.isInteger(limit) || limit < 1 || limit > 100
        ) {
            return res.status(400).json({ success: false, message: "Page and limit must be valid positive integers (limit max 100)" });
        }

        const category = req.query?.category;
        if (category !== undefined && (typeof category !== "string" || category.trim().length > 100)) {
            return res.status(400).json({ success: false, message: "Invalid category filter" });
        }

        const now = nowProvider();
        const filter = {
            status: "available",
            useBy: { $gt: now },
            pickupEnd: { $gt: now },
            $expr: {
                $and: [
                    { $lt: ["$pickupStart", "$pickupEnd"] },
                    { $lte: ["$pickupEnd", "$useBy"] },
                ],
            },
            ...(category?.trim() ? { category: category.trim() } : {}),
        };

        try {
            await expirePastDonations(now);
            const [donations, total] = await Promise.all([
                donationStore.find(filter)
                    .select(availableFields)
                    .sort({ pickupStart: 1, _id: 1 })
                    .skip((page - 1) * limit)
                    .limit(limit),
                donationStore.countDocuments(filter),
            ]);
            return res.json({
                success: true,
                data: donations,
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit),
                },
            });
        } catch (error) {
            console.error("Could not browse donations:", error.name);
            return res.status(500).json({ success: false, message: "Could not browse donations" });
        }
    };

    const getDonation = async (req, res) => {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Invalid donation ID" });
        }

        const role = req.user.role;
        if (!["restaurant", "ngo", "admin"].includes(role)) {
            return res.status(403).json({ success: false, message: "Insufficient permissions" });
        }
        if (role === "admin" && req.user.platformAdminApproved !== true) {
            return res.status(403).json({ success: false, message: "Platform administrators only" });
        }

        try {
            const donation = role === "restaurant"
                ? await donationStore.findOne({ _id: req.params.id, restaurantId: req.user.userId }).select("+pickupAddress")
                : await donationStore.findById(req.params.id).select("+pickupAddress");
            if (!donation) {
                return res.status(404).json({ success: false, message: "Donation not found" });
            }

            const data = toPlainObject(donation);
            if (role === "ngo") {
                const isClaimingNgo = sameId(data.claimedByNgoId, req.user.userId);
                delete data.restaurantId;
                if (!isClaimingNgo) {
                    delete data.claimedByNgoId;
                    delete data.claimedAt;
                }
                if (req.user.ngoVerificationStatus !== "approved" || !isClaimingNgo) {
                    delete data.pickupAddress;
                }
            }
            return res.json({ success: true, data });
        } catch (error) {
            console.error("Could not load donation:", error.name);
            return res.status(500).json({ success: false, message: "Could not load donation" });
        }
    };

    const claimDonation = async (req, res) => {
        const { id } = req.params;
        if (!isValidId(id)) {
            return res.status(400).json({ success: false, message: "Invalid donation ID" });
        }

        const now = nowProvider();
        try {
            await expirePastDonations(now, id);
            const donation = await donationStore.findOneAndUpdate(
                {
                    _id: id,
                    status: "available",
                    useBy: { $gt: now },
                    pickupEnd: { $gt: now },
                    $expr: {
                        $and: [
                            { $lt: ["$pickupStart", "$pickupEnd"] },
                            { $lte: ["$pickupEnd", "$useBy"] },
                        ],
                    },
                },
                {
                    $set: {
                        status: "reserved",
                        claimedByNgoId: req.user.userId,
                        claimedAt: now,
                    },
                },
                { new: true, runValidators: true }
            ).select("+pickupAddress");
            if (!donation) {
                const existing = await donationStore.findById(id).select("_id");
                if (!existing) {
                    return res.status(404).json({ success: false, message: "Donation not found" });
                }
                return res.status(409).json({ success: false, message: "Donation is no longer available" });
            }
            return res.json({ success: true, data: donation });
        } catch (error) {
            console.error("Could not claim donation:", error.name);
            return res.status(500).json({ success: false, message: "Could not claim donation" });
        }
    };

    const cancelDonation = async (req, res) => {
        const { id } = req.params;
        if (!isValidId(id)) {
            return res.status(400).json({ success: false, message: "Invalid donation ID" });
        }

        try {
            const donation = await donationStore.findOneAndUpdate(
                {
                    _id: id,
                    restaurantId: req.user.userId,
                    status: { $in: ["available", "reserved"] },
                },
                { $set: { status: "cancelled" } },
                { new: true, runValidators: true }
            ).select("+pickupAddress");
            if (!donation) {
                const existing = await donationStore.findById(id).select("restaurantId status");
                if (!existing || !sameId(existing.restaurantId, req.user.userId)) {
                    return res.status(404).json({ success: false, message: "Donation not found" });
                }
                return res.status(409).json({ success: false, message: "Donation can no longer be cancelled" });
            }
            return res.json({ success: true, data: donation });
        } catch (error) {
            console.error("Could not cancel donation:", error.name);
            return res.status(500).json({ success: false, message: "Could not cancel donation" });
        }
    };

    const confirmHandover = async (req, res) => {
        const { id } = req.params;
        if (!isValidId(id)) {
            return res.status(400).json({ success: false, message: "Invalid donation ID" });
        }

        const now = nowProvider();
        try {
            const donation = await donationStore.findOneAndUpdate(
                {
                    _id: id,
                    restaurantId: req.user.userId,
                    status: "reserved",
                    claimedByNgoId: { $ne: null },
                },
                { $set: { status: "handed_over", handedOverAt: now } },
                { new: true, runValidators: true }
            ).select("+pickupAddress");
            if (!donation) {
                const existing = await donationStore.findById(id).select("restaurantId status");
                if (!existing || !sameId(existing.restaurantId, req.user.userId)) {
                    return res.status(404).json({ success: false, message: "Donation not found" });
                }
                return res.status(409).json({ success: false, message: "Donation must be reserved before handover" });
            }
            return res.json({ success: true, data: donation });
        } catch (error) {
            console.error("Could not confirm donation handover:", error.name);
            return res.status(500).json({ success: false, message: "Could not confirm donation handover" });
        }
    };

    const confirmReceipt = async (req, res) => {
        const { id } = req.params;
        if (!isValidId(id)) {
            return res.status(400).json({ success: false, message: "Invalid donation ID" });
        }

        const now = nowProvider();
        try {
            const donation = await donationStore.findOneAndUpdate(
                {
                    _id: id,
                    claimedByNgoId: req.user.userId,
                    status: "handed_over",
                },
                { $set: { status: "completed", completedAt: now } },
                { new: true, runValidators: true }
            ).select("+pickupAddress");
            if (!donation) {
                const existing = await donationStore.findById(id).select("claimedByNgoId status");
                if (!existing) {
                    return res.status(404).json({ success: false, message: "Donation not found" });
                }
                if (!sameId(existing.claimedByNgoId, req.user.userId)) {
                    return res.status(404).json({ success: false, message: "Donation not found" });
                }
                return res.status(409).json({ success: false, message: "Donation must be handed over before receipt confirmation" });
            }
            const data = toPlainObject(donation);
            delete data.pickupAddress;
            return res.json({ success: true, data });
        } catch (error) {
            console.error("Could not confirm donation receipt:", error.name);
            return res.status(500).json({ success: false, message: "Could not confirm donation receipt" });
        }
    };

    return {
        createDonation,
        listMyDonations,
        listNgoClaims,
        listAvailableDonations,
        getDonation,
        claimDonation,
        cancelDonation,
        confirmHandover,
        confirmReceipt,
        expirePastDonations,
    };
};

const handlers = createDonationHandlers(donationModel);

export const {
    createDonation,
    listMyDonations,
    listNgoClaims,
    listAvailableDonations,
    getDonation,
    claimDonation,
    cancelDonation,
    confirmHandover,
    confirmReceipt,
} = handlers;
export { createDonationHandlers, validateDonationInput };
