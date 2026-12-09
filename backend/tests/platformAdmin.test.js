import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import userModel from "../models/userModel.js";
import donationModel from "../models/donationModel.js";
import authMiddleware from "../middleware/auth.js";
import adminOnly from "../middleware/adminOnly.js";
import platformAdminRouter from "../routes/platformAdminRoutes.js";
import userRouter from "../routes/userRoute.js";
import { loginUser } from "../controllers/userController.js";
import { createPlatformAdminHandlers } from "../controllers/platformAdminController.js";

const adminId = "507f1f77bcf86cd799439031";
const restaurantId = "507f1f77bcf86cd799439032";

const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

const invoke = async (handler, request) => {
    const response = makeResponse();
    await handler(request, response);
    return response;
};

test("Platform Admin login reuses the shared login route and authorization checks current database state", async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindOne = userModel.findOne;
    const originalFindById = userModel.findById;
    const originalCompare = bcrypt.compare;
    const admin = {
        _id: new mongoose.Types.ObjectId(adminId),
        name: "Replate Admin",
        email: "platform@example.test",
        password: "stored-hash",
        role: "admin",
        accountStatus: "active",
        platformAdminApproved: true,
    };
    process.env.JWT_SECRET = "platform-admin-login-test-secret";
    userModel.findOne = async () => admin;
    userModel.findById = () => ({ select: async () => admin });
    bcrypt.compare = async (password, passwordHash) => password === "password123" && passwordHash === "stored-hash";
    t.after(() => {
        userModel.findOne = originalFindOne;
        userModel.findById = originalFindById;
        bcrypt.compare = originalCompare;
        if (originalSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalSecret;
    });

    const loginResponse = await invoke(loginUser, {
        body: { email: admin.email, password: "password123" },
    });
    assert.equal(loginResponse.body.success, true);
    assert.equal(loginResponse.body.role, "admin");
    assert.equal(typeof loginResponse.body.token, "string");
    assert.equal(userRouter.stack.some((layer) => layer.route?.path === "/login" && layer.route.methods.post), true);

    const request = { headers: { token: loginResponse.body.token } };
    const authResponse = makeResponse();
    let authenticated = false;
    await authMiddleware(request, authResponse, () => {
        authenticated = true;
    });
    assert.equal(authenticated, true);
    let authorized = false;
    adminOnly(request, authResponse, () => {
        authorized = true;
    });
    assert.equal(authorized, true);
    assert.equal(jwt.verify(loginResponse.body.token, process.env.JWT_SECRET).role, "admin");
});

test("Platform Admin routes share authentication and database-backed admin authorization", () => {
    assert.equal(platformAdminRouter.stack[0].handle, authMiddleware);
    assert.equal(platformAdminRouter.stack[1].handle, adminOnly);
    for (const user of [
        { role: "user", platformAdminApproved: true },
        { role: "restaurant", platformAdminApproved: true },
        { role: "ngo", platformAdminApproved: true },
        { role: "admin", platformAdminApproved: false },
    ]) {
        const response = makeResponse();
        let nextCalled = false;
        adminOnly({ user }, response, () => { nextCalled = true; });
        assert.equal(response.statusCode, 403);
        assert.equal(nextCalled, false);
    }
    for (const [path, method] of [
        ["/dashboard/stats", "get"],
        ["/accounts", "get"],
        ["/accounts/:accountId/status", "patch"],
        ["/donations", "get"],
    ]) {
        assert.ok(platformAdminRouter.stack.some((layer) => (
            layer.route?.path === path && layer.route.methods[method]
        )));
    }
});

test("dashboard statistics return zeroes for an empty database and count each lifecycle status", async () => {
    const userFilters = [];
    const donationFilters = [];
    const handlers = createPlatformAdminHandlers(
        { countDocuments: async (filter) => { userFilters.push(filter); return 0; } },
        { countDocuments: async (filter) => { donationFilters.push(filter); return 0; } }
    );
    const response = await invoke(handlers.getDashboardStats, {});

    assert.equal(response.body.success, true);
    assert.deepEqual(response.body.data, {
        restaurants: { total: 0, pending: 0, approved: 0, rejected: 0 },
        ngos: { total: 0, pending: 0, approved: 0, rejected: 0 },
        donations: {
            total: 0,
            available: 0,
            reserved: 0,
            handedOver: 0,
            completed: 0,
            expiredOrCancelled: 0,
        },
    });
    assert.equal(userFilters.some((filter) => filter.role === "restaurant" && filter.$or?.[0].restaurantApprovalStatus === "pending"), true);
    assert.equal(userFilters.some((filter) => filter.role === "ngo" && filter.$or?.[0].ngoVerificationStatus === "pending"), true);
    assert.equal(donationFilters.some((filter) => filter.status === "handed_over"), true);
    assert.equal(donationFilters.some((filter) => filter.status?.$in?.includes("cancelled")), true);
});

test("account listing validates filters, paginates, and excludes credentials and cart data", async () => {
    let findFilter;
    let projection;
    let skip;
    let limit;
    const query = {
        select(value) { projection = value; return this; },
        populate() { return this; },
        sort() { return this; },
        skip(value) { skip = value; return this; },
        limit(value) { limit = value; return Promise.resolve([{ _id: restaurantId, name: "Kitchen", role: "restaurant" }]); },
    };
    const handlers = createPlatformAdminHandlers({
        find(filter) { findFilter = filter; return query; },
        countDocuments: async () => 21,
    }, { countDocuments: async () => 0 });
    const response = await invoke(handlers.listAccounts, {
        query: { role: "restaurant", status: "active", search: "kitchen.*", page: "2", limit: "10" },
    });

    assert.equal(response.body.success, true);
    assert.deepEqual(findFilter.$and[0], { role: "restaurant" });
    assert.deepEqual(findFilter.$and[1].$or[0], { accountStatus: "active" });
    assert.equal(findFilter.$and[2].$or[0].name.source, "kitchen\\.\\*");
    assert.equal(skip, 10);
    assert.equal(limit, 10);
    assert.equal(response.body.pagination.totalPages, 3);
    assert.equal(projection.includes("password"), false);
    assert.equal(projection.includes("cartData"), false);

    const invalid = await invoke(handlers.listAccounts, { query: { role: "root" } });
    assert.equal(invalid.statusCode, 400);
});

test("account status changes record the admin and timestamp, reject self-lockout and enforce transitions", async () => {
    const calls = [];
    const handlers = createPlatformAdminHandlers({
        findById: () => ({ select: async () => ({ _id: restaurantId, role: "restaurant", accountStatus: "active" }) }),
        findOneAndUpdate: async (filter, update, options) => {
            calls.push({ filter, update, options });
            return { _id: restaurantId, name: "Kitchen", role: "restaurant", ...update.$set };
        },
    }, { countDocuments: async () => 0 }, () => new Date("2026-12-08T10:00:00.000Z"));

    const suspended = await invoke(handlers.updateAccountStatus, {
        params: { accountId: restaurantId },
        body: { status: "suspended", role: "admin" },
        user: { userId: adminId },
    });
    assert.equal(suspended.body.data.accountStatus, "suspended");
    assert.equal(calls[0].update.$set.accountStatusUpdatedBy, adminId);
    assert.equal(calls[0].update.$set.accountStatusUpdatedAt.toISOString(), "2026-12-08T10:00:00.000Z");
    assert.equal(calls[0].filter.role, "restaurant");

    const selfSuspension = await invoke(handlers.updateAccountStatus, {
        params: { accountId: adminId },
        body: { status: "suspended" },
        user: { userId: adminId },
    });
    assert.equal(selfSuspension.statusCode, 403);

    const selfBlock = await invoke(handlers.updateAccountStatus, {
        params: { accountId: adminId.toUpperCase() },
        body: { status: "blocked" },
        user: { userId: adminId },
    });
    assert.equal(selfBlock.statusCode, 403);

    const invalidStatus = await invoke(handlers.updateAccountStatus, {
        params: { accountId: restaurantId },
        body: { status: "admin" },
        user: { userId: adminId },
    });
    assert.equal(invalidStatus.statusCode, 400);

    const invalidId = await invoke(handlers.updateAccountStatus, {
        params: { accountId: "not-an-id" },
        body: { status: "suspended" },
        user: { userId: adminId },
    });
    assert.equal(invalidId.statusCode, 400);
    assert.equal(calls.length, 1);
});

test("suspended accounts can be reactivated and blocked is supported by the account model", async () => {
    let currentStatus = "suspended";
    const handlers = createPlatformAdminHandlers({
        findById: () => ({ select: async () => ({ _id: restaurantId, role: "restaurant", accountStatus: currentStatus }) }),
        findOneAndUpdate: async (_filter, update) => {
            currentStatus = update.$set.accountStatus;
            return { _id: restaurantId, accountStatus: currentStatus };
        },
    }, { countDocuments: async () => 0 });

    const response = await invoke(handlers.updateAccountStatus, {
        params: { accountId: restaurantId },
        body: { status: "active" },
        user: { userId: adminId },
    });
    assert.equal(response.body.data.accountStatus, "active");
    assert.equal(userModel.schema.path("accountStatus").enumValues.includes("blocked"), true);
});

test("donation monitoring filters and paginates while excluding pickup address", async () => {
    let filter;
    let projection;
    let skip;
    let limit;
    const populations = [];
    const query = {
        select(value) { projection = value; return this; },
        populate(value) { populations.push(value); return this; },
        sort() { return this; },
        skip(value) { skip = value; return this; },
        limit(value) { limit = value; return Promise.resolve([]); },
    };
    const handlers = createPlatformAdminHandlers(
        { countDocuments: async () => 0 },
        {
            find(value) { filter = value; return query; },
            countDocuments: async () => 2,
        }
    );
    const response = await invoke(handlers.listDonations, {
        query: { status: "reserved", search: "meal", page: "2", limit: "1" },
    });

    assert.equal(response.body.success, true);
    assert.deepEqual(filter.$and[0], { status: "reserved" });
    assert.equal(filter.$and[1].foodName.source, "meal");
    assert.equal(skip, 1);
    assert.equal(limit, 1);
    assert.equal(response.body.pagination.totalPages, 2);
    assert.equal(projection.includes("pickupAddress"), false);
    assert.equal(populations.length, 2);
    assert.deepEqual(populations[0], { path: "restaurantId", select: "name" });
    assert.deepEqual(populations[1], { path: "claimedByNgoId", select: "name" });

    const invalid = await invoke(handlers.listDonations, { query: { status: "returned" } });
    assert.equal(invalid.statusCode, 400);
});
