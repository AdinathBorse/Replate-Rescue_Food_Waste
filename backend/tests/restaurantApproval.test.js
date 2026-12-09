import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import userModel from "../models/userModel.js";
import authMiddleware from "../middleware/auth.js";
import approvedRestaurantOnly from "../middleware/approvedRestaurantOnly.js";
import { platformAdminOnly, restaurantOnly } from "../middleware/requireRole.js";
import { registerRestaurant } from "../controllers/userController.js";
import { createRestaurantApprovalHandlers } from "../controllers/restaurantApprovalController.js";

const restaurantId = "507f1f77bcf86cd799439011";
const adminId = "507f1f77bcf86cd799439012";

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

const invoke = async (middleware, user) => {
    const response = makeResponse();
    let nextCalled = false;
    await middleware({ user }, response, () => {
        nextCalled = true;
    });
    return { response, nextCalled };
};

const makeQuery = (result) => ({
    select() {
        return this;
    },
    sort() {
        return this;
    },
    then(resolve, reject) {
        return Promise.resolve(result).then(resolve, reject);
    },
});

test("new restaurant registration is pending and ignores client-supplied role and approval status", async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindOne = userModel.findOne;
    const originalSave = userModel.prototype.save;
    let savedUser;
    process.env.JWT_SECRET = "restaurant-registration-test-secret";
    userModel.findOne = async () => null;
    userModel.prototype.save = async function save() {
        savedUser = this;
        this._id = new mongoose.Types.ObjectId(restaurantId);
        return this;
    };
    t.after(() => {
        userModel.findOne = originalFindOne;
        userModel.prototype.save = originalSave;
        if (originalSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalSecret;
        }
    });

    const response = makeResponse();
    await registerRestaurant({
        body: {
            name: "Test Restaurant",
            email: "restaurant@example.test",
            password: "password123",
            role: "admin",
            restaurantApprovalStatus: "approved",
        },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(savedUser.role, "restaurant");
    assert.equal(savedUser.restaurantApprovalStatus, "pending");
    assert.equal(response.body.role, "restaurant");
});

test("pending restaurants retain regular food access but cannot pass the donation approval guard", async () => {
    const pendingRestaurant = {
        role: "restaurant",
        accountStatus: "active",
        restaurantApprovalStatus: "pending",
    };
    assert.equal((await invoke(restaurantOnly, pendingRestaurant)).nextCalled, true);
    assert.equal((await invoke(approvedRestaurantOnly, pendingRestaurant)).response.statusCode, 403);
    assert.equal((await invoke(approvedRestaurantOnly, {
        ...pendingRestaurant,
        restaurantApprovalStatus: "approved",
    })).nextCalled, true);
    assert.equal((await invoke(approvedRestaurantOnly, {
        ...pendingRestaurant,
        restaurantApprovalStatus: "rejected",
    })).response.statusCode, 403);
});

test("donation approval guard rejects inactive or non-restaurant accounts", async () => {
    assert.equal((await invoke(approvedRestaurantOnly, {
        role: "restaurant",
        accountStatus: "suspended",
        restaurantApprovalStatus: "approved",
    })).response.statusCode, 403);
    assert.equal((await invoke(approvedRestaurantOnly, {
        role: "user",
        accountStatus: "active",
        restaurantApprovalStatus: "approved",
    })).response.statusCode, 403);
});

test("authentication carries current account and restaurant approval status from MongoDB", async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindById = userModel.findById;
    const secret = "restaurant-auth-test-secret";
    process.env.JWT_SECRET = secret;
    userModel.findById = () => ({
        select: async () => ({
            _id: restaurantId,
            role: "restaurant",
            accountStatus: "active",
            restaurantApprovalStatus: "approved",
        }),
    });
    t.after(() => {
        userModel.findById = originalFindById;
        if (originalSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalSecret;
        }
    });

    const response = makeResponse();
    const request = {
        headers: { token: jwt.sign({ id: restaurantId, role: "restaurant" }, secret) },
    };
    let nextCalled = false;
    await authMiddleware(request, response, () => {
        nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(request.user.accountStatus, "active");
    assert.equal(request.user.restaurantApprovalStatus, "approved");
});

test("customers and restaurants cannot use the platform approval authorization guard", async () => {
    assert.equal((await invoke(platformAdminOnly, { role: "user" })).response.statusCode, 403);
    assert.equal((await invoke(platformAdminOnly, { role: "restaurant" })).response.statusCode, 403);
    assert.equal((await invoke(platformAdminOnly, {
        role: "admin",
        platformAdminApproved: true,
    })).nextCalled, true);
});

test("platform admins can approve and reject restaurants with review metadata", async () => {
    const updates = [];
    const store = {
        findOneAndUpdate: async (filter, update, options) => {
            updates.push({ filter, update, options });
            return { _id: restaurantId, role: "restaurant", ...update.$set };
        },
    };
    const handlers = createRestaurantApprovalHandlers(store);
    const adminRequest = {
        params: { restaurantId },
        user: { userId: adminId, role: "admin", platformAdminApproved: true },
    };
    const approvedResponse = makeResponse();
    await handlers.approveRestaurant(adminRequest, approvedResponse);
    assert.equal(approvedResponse.statusCode, 200);
    assert.equal(updates[0].filter.role, "restaurant");
    assert.equal(updates[0].update.$set.restaurantApprovalStatus, "approved");
    assert.equal(updates[0].update.$set.restaurantReviewedBy, adminId);
    assert.ok(updates[0].update.$set.restaurantReviewedAt instanceof Date);

    const rejectedResponse = makeResponse();
    await handlers.rejectRestaurant({
        ...adminRequest,
        body: { reason: "Please provide current food-safety documentation." },
    }, rejectedResponse);
    assert.equal(rejectedResponse.statusCode, 200);
    assert.equal(updates[1].update.$set.restaurantApprovalStatus, "rejected");
    assert.equal(
        updates[1].update.$set.restaurantRejectionReason,
        "Please provide current food-safety documentation."
    );
});

test("restaurants cannot approve themselves and rejection requires a reason", async () => {
    let updateCalls = 0;
    const handlers = createRestaurantApprovalHandlers({
        findOneAndUpdate: async () => {
            updateCalls += 1;
            return { _id: restaurantId };
        },
    });
    const selfRequest = {
        params: { restaurantId },
        user: { userId: restaurantId, role: "admin" },
    };
    const selfResponse = makeResponse();
    await handlers.approveRestaurant(selfRequest, selfResponse);
    assert.equal(selfResponse.statusCode, 403);

    const noReasonResponse = makeResponse();
    await handlers.rejectRestaurant({
        ...selfRequest,
        user: { userId: adminId, role: "admin" },
        body: { reason: "   " },
    }, noReasonResponse);
    assert.equal(noReasonResponse.statusCode, 400);
    assert.equal(updateCalls, 0);
});

test("approval API listing only returns restaurant accounts and supports review statuses", async () => {
    const filters = [];
    const handlers = createRestaurantApprovalHandlers({
        find: (filter) => {
            filters.push(filter);
            return makeQuery([]);
        },
    });
    const response = makeResponse();
    await handlers.listRestaurants({
        query: { status: "pending" },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(filters[0].role, "restaurant");
    assert.equal(filters[0].$or[0].restaurantApprovalStatus, "pending");

    const invalidResponse = makeResponse();
    await handlers.listRestaurants({ query: { status: "all" } }, invalidResponse);
    assert.equal(invalidResponse.statusCode, 400);
});
