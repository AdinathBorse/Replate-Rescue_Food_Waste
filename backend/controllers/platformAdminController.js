import mongoose from "mongoose";
import userModel from "../models/userModel.js";
import donationModel from "../models/donationModel.js";

const userFields = [
    "_id",
    "name",
    "email",
    "role",
    "accountStatus",
    "accountStatusUpdatedAt",
    "accountStatusUpdatedBy",
    "createdAt",
].join(" ");

const donationFields = [
    "_id",
    "restaurantId",
    "claimedByNgoId",
    "foodName",
    "quantity",
    "unit",
    "createdAt",
    "useBy",
    "status",
    "claimedAt",
    "handedOverAt",
    "completedAt",
].join(" ");

const roles = ["user", "restaurant", "ngo", "admin"];
const accountStatuses = ["active", "suspended", "blocked"];
const donationStatuses = ["available", "reserved", "handed_over", "completed", "expired", "cancelled"];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parsePagination = (query) => {
    const page = query?.page === undefined ? 1 : Number(query.page);
    const limit = query?.limit === undefined ? 20 : Number(query.limit);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        return { error: "Page and limit must be valid positive integers (limit max 100)" };
    }
    return { page, limit };
};

const countStatus = (userStore, role, field, status) => {
    const filter = { role };
    if (status === "pending") {
        filter.$or = [
            { [field]: "pending" },
            { [field]: { $exists: false } },
        ];
    } else {
        filter[field] = status;
    }
    return userStore.countDocuments(filter);
};

const createPlatformAdminHandlers = (userStore, donationStore, nowProvider = () => new Date()) => {
    const getDashboardStats = async (_req, res) => {
        try {
            const [
                restaurantTotal,
                restaurantPending,
                restaurantApproved,
                restaurantRejected,
                ngoTotal,
                ngoPending,
                ngoApproved,
                ngoRejected,
                donationTotal,
                donationAvailable,
                donationReserved,
                donationHandedOver,
                donationCompleted,
                donationExpiredOrCancelled,
            ] = await Promise.all([
                userStore.countDocuments({ role: "restaurant" }),
                countStatus(userStore, "restaurant", "restaurantApprovalStatus", "pending"),
                countStatus(userStore, "restaurant", "restaurantApprovalStatus", "approved"),
                countStatus(userStore, "restaurant", "restaurantApprovalStatus", "rejected"),
                userStore.countDocuments({ role: "ngo" }),
                countStatus(userStore, "ngo", "ngoVerificationStatus", "pending"),
                countStatus(userStore, "ngo", "ngoVerificationStatus", "approved"),
                countStatus(userStore, "ngo", "ngoVerificationStatus", "rejected"),
                donationStore.countDocuments({}),
                donationStore.countDocuments({ status: "available" }),
                donationStore.countDocuments({ status: "reserved" }),
                donationStore.countDocuments({ status: "handed_over" }),
                donationStore.countDocuments({ status: "completed" }),
                donationStore.countDocuments({ status: { $in: ["expired", "cancelled"] } }),
            ]);
            return res.json({
                success: true,
                data: {
                    restaurants: {
                        total: restaurantTotal,
                        pending: restaurantPending,
                        approved: restaurantApproved,
                        rejected: restaurantRejected,
                    },
                    ngos: {
                        total: ngoTotal,
                        pending: ngoPending,
                        approved: ngoApproved,
                        rejected: ngoRejected,
                    },
                    donations: {
                        total: donationTotal,
                        available: donationAvailable,
                        reserved: donationReserved,
                        handedOver: donationHandedOver,
                        completed: donationCompleted,
                        expiredOrCancelled: donationExpiredOrCancelled,
                    },
                },
            });
        } catch (error) {
            console.error("Could not load Platform Admin dashboard statistics:", error.name);
            return res.status(500).json({ success: false, message: "Could not load dashboard statistics" });
        }
    };

    const listAccounts = async (req, res) => {
        const pagination = parsePagination(req.query);
        if (pagination.error) {
            return res.status(400).json({ success: false, message: pagination.error });
        }

        const { role, status, search } = req.query ?? {};
        if (role !== undefined && role !== "" && !roles.includes(role)) {
            return res.status(400).json({ success: false, message: "Invalid account role filter" });
        }
        if (status !== undefined && status !== "" && !accountStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid account status filter" });
        }
        if (search !== undefined && (typeof search !== "string" || search.trim().length > 100)) {
            return res.status(400).json({ success: false, message: "Search must be a string of at most 100 characters" });
        }

        const clauses = [];
        if (role) clauses.push({ role });
        if (status === "active") {
            clauses.push({
                $or: [
                    { accountStatus: "active" },
                    { accountStatus: { $exists: false } },
                ],
            });
        } else if (status) {
            clauses.push({ accountStatus: status });
        }
        if (search?.trim()) {
            const expression = new RegExp(escapeRegex(search.trim()), "i");
            clauses.push({ $or: [{ name: expression }, { email: expression }] });
        }
        const filter = clauses.length ? { $and: clauses } : {};

        try {
            const [accounts, total] = await Promise.all([
                userStore.find(filter)
                    .select(userFields)
                    .populate({ path: "accountStatusUpdatedBy", select: "name" })
                    .sort({ createdAt: -1, _id: -1 })
                    .skip((pagination.page - 1) * pagination.limit)
                    .limit(pagination.limit),
                userStore.countDocuments(filter),
            ]);
            return res.json({
                success: true,
                data: accounts,
                pagination: {
                    page: pagination.page,
                    limit: pagination.limit,
                    total,
                    totalPages: Math.ceil(total / pagination.limit),
                },
            });
        } catch (error) {
            console.error("Could not list Platform Admin accounts:", error.name);
            return res.status(500).json({ success: false, message: "Could not list accounts" });
        }
    };

    const updateAccountStatus = async (req, res) => {
        const { accountId } = req.params;
        const { status } = req.body ?? {};
        if (!mongoose.isValidObjectId(accountId)) {
            return res.status(400).json({ success: false, message: "Invalid account ID" });
        }
        if (!accountStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: "Status must be active, suspended, or blocked" });
        }
        const normalizedAccountId = new mongoose.Types.ObjectId(accountId).toString();

        try {
            const account = await userStore.findById(normalizedAccountId).select("_id role accountStatus");
            if (!account) {
                return res.status(404).json({ success: false, message: "Account not found" });
            }
            if (normalizedAccountId === req.user.userId && status !== "active") {
                return res.status(403).json({ success: false, message: "You cannot suspend or block your own account" });
            }

            const currentStatus = account.accountStatus ?? "active";
            const allowedTransition = (
                (status === "suspended" && currentStatus === "active")
                || (status === "blocked" && ["active", "suspended"].includes(currentStatus))
                || (status === "active" && currentStatus === "suspended")
            );
            if (!allowedTransition) {
                return res.status(409).json({ success: false, message: `Account cannot transition from ${currentStatus} to ${status}` });
            }

            const currentStatusFilter = currentStatus === "active"
                ? {
                    $or: [
                        { accountStatus: "active" },
                        { accountStatus: { $exists: false } },
                    ],
                }
                : { accountStatus: currentStatus };
            const updatedAccount = await userStore.findOneAndUpdate(
                { _id: normalizedAccountId, role: account.role, ...currentStatusFilter },
                {
                    $set: {
                        accountStatus: status,
                        accountStatusUpdatedAt: nowProvider(),
                        accountStatusUpdatedBy: req.user.userId,
                    },
                },
                { new: true, runValidators: true, projection: userFields }
            );
            if (!updatedAccount) {
                return res.status(409).json({ success: false, message: "Account status changed before this update could be applied" });
            }
            return res.json({ success: true, data: updatedAccount });
        } catch (error) {
            console.error("Could not update account status:", error.name);
            return res.status(500).json({ success: false, message: "Could not update account status" });
        }
    };

    const listDonations = async (req, res) => {
        const pagination = parsePagination(req.query);
        if (pagination.error) {
            return res.status(400).json({ success: false, message: pagination.error });
        }

        const { status, search } = req.query ?? {};
        if (status !== undefined && status !== "" && !donationStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid donation status filter" });
        }
        if (search !== undefined && (typeof search !== "string" || search.trim().length > 100)) {
            return res.status(400).json({ success: false, message: "Search must be a string of at most 100 characters" });
        }

        const clauses = [];
        if (status) clauses.push({ status });
        if (search?.trim()) {
            clauses.push({ foodName: new RegExp(escapeRegex(search.trim()), "i") });
        }
        const filter = clauses.length ? { $and: clauses } : {};

        try {
            const [donations, total] = await Promise.all([
                donationStore.find(filter)
                    .select(donationFields)
                    .populate({ path: "restaurantId", select: "name" })
                    .populate({ path: "claimedByNgoId", select: "name" })
                    .sort({ createdAt: -1, _id: -1 })
                    .skip((pagination.page - 1) * pagination.limit)
                    .limit(pagination.limit),
                donationStore.countDocuments(filter),
            ]);
            return res.json({
                success: true,
                data: donations,
                pagination: {
                    page: pagination.page,
                    limit: pagination.limit,
                    total,
                    totalPages: Math.ceil(total / pagination.limit),
                },
            });
        } catch (error) {
            console.error("Could not list donations for Platform Admin:", error.name);
            return res.status(500).json({ success: false, message: "Could not list donations" });
        }
    };

    return { getDashboardStats, listAccounts, updateAccountStatus, listDonations };
};

const handlers = createPlatformAdminHandlers(userModel, donationModel);

export const {
    getDashboardStats,
    listAccounts,
    updateAccountStatus,
    listDonations,
} = handlers;
export { createPlatformAdminHandlers };
