import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import userModel from "../models/userModel.js";
import { registerNgo } from "../controllers/userController.js";
import { getNgoVerificationStatus } from "../controllers/ngoController.js";
import { createNgoVerificationHandlers } from "../controllers/ngoVerificationController.js";
import { ngoOnly, platformAdminOnly } from "../middleware/requireRole.js";
import authMiddleware from "../middleware/auth.js";
import userRouter from "../routes/userRoute.js";
import ngoAdminRouter from "../routes/ngoAdminRoutes.js";

const ngoId = "507f1f77bcf86cd799439021";
const adminId = "507f1f77bcf86cd799439022";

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

const invoke = async (middleware, user) => {
    const response = makeResponse();
    let nextCalled = false;
    await middleware({ user }, response, () => {
        nextCalled = true;
    });
    return { response, nextCalled };
};

const invokePlatformAdmin = async (handler, request, response) => {
    let authorized = false;
    platformAdminOnly(request, response, () => {
        authorized = true;
    });
    if (authorized) {
        await handler(request, response);
    }
};

test("NGO registration creates a pending NGO and ignores submitted role or verification status", async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindOne = userModel.findOne;
    const originalSave = userModel.prototype.save;
    let savedUser;
    process.env.JWT_SECRET = "ngo-registration-test-secret";
    userModel.findOne = async () => null;
    userModel.prototype.save = async function save() {
        savedUser = this;
        this._id = new mongoose.Types.ObjectId(ngoId);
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
    await registerNgo({
        body: {
            name: "Community NGO",
            email: "ngo@example.test",
            password: "password123",
            role: "admin",
            ngoVerificationStatus: "approved",
        },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(savedUser.role, "ngo");
    assert.equal(savedUser.ngoVerificationStatus, "pending");
    assert.equal(response.body.role, "ngo");
    assert.equal(response.body.ngoVerificationStatus, "pending");
});

test("duplicate NGO registration returns conflict without saving another account", async (t) => {
    const originalFindOne = userModel.findOne;
    const originalSave = userModel.prototype.save;
    let saveCalled = false;
    userModel.findOne = async () => ({ _id: ngoId });
    userModel.prototype.save = async () => {
        saveCalled = true;
    };
    t.after(() => {
        userModel.findOne = originalFindOne;
        userModel.prototype.save = originalSave;
    });

    const response = makeResponse();
    await registerNgo({
        body: {
            name: "Community NGO",
            email: "duplicate@example.test",
            password: "password123",
        },
    }, response);

    assert.equal(response.statusCode, 409);
    assert.equal(saveCalled, false);
});

test("duplicate-key race during NGO registration also returns conflict", async (t) => {
    const originalFindOne = userModel.findOne;
    const originalSave = userModel.prototype.save;
    userModel.findOne = async () => null;
    userModel.prototype.save = async () => {
        throw Object.assign(new Error("duplicate key"), { code: 11000 });
    };
    t.after(() => {
        userModel.findOne = originalFindOne;
        userModel.prototype.save = originalSave;
    });

    const response = makeResponse();
    await registerNgo({
        body: {
            name: "Community NGO",
            email: "race@example.test",
            password: "password123",
        },
    }, response);

    assert.equal(response.statusCode, 409);
});

test("only authenticated NGO-role users can read their own verification status", async (t) => {
    const originalFindOne = userModel.findOne;
    let queryFilter;
    userModel.findOne = (filter) => {
        queryFilter = filter;
        return makeQuery({
            ngoVerificationStatus: "rejected",
            ngoRejectionReason: "Registration proof is required.",
            ngoReviewedAt: new Date("2026-01-02T00:00:00.000Z"),
        });
    };
    t.after(() => {
        userModel.findOne = originalFindOne;
    });

    assert.equal((await invoke(ngoOnly, { role: "user" })).response.statusCode, 403);
    assert.equal((await invoke(ngoOnly, { role: "restaurant" })).response.statusCode, 403);
    assert.equal((await invoke(ngoOnly, { role: "ngo" })).nextCalled, true);

    const response = makeResponse();
    await getNgoVerificationStatus({ user: { userId: ngoId, role: "ngo" } }, response);
    assert.deepEqual(queryFilter, { _id: ngoId, role: "ngo" });
    assert.equal(response.body.data.status, "rejected");
    assert.equal(response.body.data.rejectionReason, "Registration proof is required.");
    assert.equal(response.body.data.ngoReviewedBy, undefined);
});

test("NGO verification status route is read-only", () => {
    const statusRoute = userRouter.stack.find((layer) => layer.route?.path === "/ngo/status");
    assert.ok(statusRoute);
    assert.equal(statusRoute.route.methods.get, true);
    assert.equal(Object.keys(statusRoute.route.methods).length, 1);
});

test("NGO admin routes are separately guarded by authentication and Platform Admin authorization", () => {
    assert.equal(ngoAdminRouter.stack[0].handle, authMiddleware);
    assert.equal(ngoAdminRouter.stack[1].handle, platformAdminOnly);
    assert.equal(ngoAdminRouter.stack.some((layer) => layer.route?.path === "/"), true);
});

test("only Platform Admin can approve NGO applications", async () => {
    let updateCalls = 0;
    const handlers = createNgoVerificationHandlers({
        findOneAndUpdate: async () => {
            updateCalls += 1;
            return { _id: ngoId, ngoVerificationStatus: "approved" };
        },
    });
    const response = makeResponse();
    await invokePlatformAdmin(handlers.approveNgo, {
        params: { ngoId },
        user: { userId: ngoId, role: "ngo" },
    }, response);

    assert.equal(response.statusCode, 403);
    assert.equal(updateCalls, 0);
});

test("Platform Admin can approve and reject NGOs with review metadata", async () => {
    const updates = [];
    const handlers = createNgoVerificationHandlers({
        findOneAndUpdate: async (filter, update, options) => {
            updates.push({ filter, update, options });
            return { _id: ngoId, role: "ngo", ...update.$set };
        },
    });
    const adminRequest = {
        params: { ngoId },
        user: { userId: adminId, role: "admin", platformAdminApproved: true },
    };
    const approvedResponse = makeResponse();
    await invokePlatformAdmin(handlers.approveNgo, adminRequest, approvedResponse);
    assert.equal(approvedResponse.statusCode, 200);
    assert.equal(updates[0].filter.role, "ngo");
    assert.equal(updates[0].update.$set.ngoVerificationStatus, "approved");
    assert.equal(updates[0].update.$set.ngoReviewedBy, adminId);
    assert.ok(updates[0].update.$set.ngoReviewedAt instanceof Date);

    const rejectedResponse = makeResponse();
    await invokePlatformAdmin(handlers.rejectNgo, {
        ...adminRequest,
        body: { reason: "Please submit valid registration documentation." },
    }, rejectedResponse);
    assert.equal(rejectedResponse.statusCode, 200);
    assert.equal(updates[1].update.$set.ngoVerificationStatus, "rejected");
    assert.equal(
        updates[1].update.$set.ngoRejectionReason,
        "Please submit valid registration documentation."
    );
});

test("NGO cannot approve itself or another NGO and rejection requires a reason", async () => {
    let updateCalls = 0;
    const handlers = createNgoVerificationHandlers({
        findOneAndUpdate: async () => {
            updateCalls += 1;
            return { _id: ngoId };
        },
    });
    const response = makeResponse();
    await invokePlatformAdmin(handlers.approveNgo, {
        params: { ngoId },
        user: { userId: ngoId, role: "ngo" },
    }, response);
    assert.equal(response.statusCode, 403);
    assert.equal(updateCalls, 0);

    const selfResponse = makeResponse();
    await handlers.approveNgo({
        params: { ngoId },
        user: { userId: ngoId, role: "admin" },
    }, selfResponse);
    assert.equal(selfResponse.statusCode, 403);

    const noReasonResponse = makeResponse();
    await handlers.rejectNgo({
        params: { ngoId },
        user: { userId: adminId, role: "admin" },
        body: { reason: "  " },
    }, noReasonResponse);
    assert.equal(noReasonResponse.statusCode, 400);
    assert.equal(updateCalls, 0);
});

test("NGO review listing is scoped to NGO role and verification status", async () => {
    const filters = [];
    const handlers = createNgoVerificationHandlers({
        find: (filter) => {
            filters.push(filter);
            return makeQuery([]);
        },
    });
    const response = makeResponse();
    await handlers.listNgos({ query: { status: "pending" } }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(filters[0], {
        role: "ngo",
        $or: [
            { ngoVerificationStatus: "pending" },
            { ngoVerificationStatus: { $exists: false } },
        ],
    });

    const invalidResponse = makeResponse();
    await handlers.listNgos({ query: { status: "all" } }, invalidResponse);
    assert.equal(invalidResponse.statusCode, 400);
});
