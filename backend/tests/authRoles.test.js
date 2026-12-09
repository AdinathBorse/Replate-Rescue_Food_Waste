import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import userModel from "../models/userModel.js";
import authMiddleware from "../middleware/auth.js";
import {
    customerOnly,
    ngoOnly,
    platformAdminOnly,
    restaurantOnly,
} from "../middleware/requireRole.js";

const invoke = async (middleware, user) => {
    const response = {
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
    };
    let nextCalled = false;
    await middleware({ user }, response, () => {
        nextCalled = true;
    });
    return { response, nextCalled };
};

test("customer and restaurant guards only allow their matching role", async () => {
    assert.equal((await invoke(customerOnly, { role: "user" })).nextCalled, true);
    assert.equal((await invoke(customerOnly, { role: "restaurant" })).response.statusCode, 403);
    assert.equal((await invoke(restaurantOnly, { role: "restaurant" })).nextCalled, true);
    assert.equal((await invoke(restaurantOnly, { role: "user" })).response.statusCode, 403);
});

test("NGO and platform administrator guards require explicit role approval", async () => {
    assert.equal((await invoke(ngoOnly, { role: "ngo" })).nextCalled, true);
    assert.equal((await invoke(platformAdminOnly, {
        role: "admin",
        platformAdminApproved: false,
    })).response.statusCode, 403);
    assert.equal((await invoke(platformAdminOnly, {
        role: "admin",
        platformAdminApproved: true,
    })).nextCalled, true);
    assert.equal((await invoke(platformAdminOnly, {
        role: "restaurant",
        platformAdminApproved: true,
    })).response.statusCode, 403);
});

test("authentication uses the current database role and blocks suspended accounts", async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindById = userModel.findById;
    const secret = "auth-role-test-secret";
    process.env.JWT_SECRET = secret;

    t.after(() => {
        userModel.findById = originalFindById;
        if (originalSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalSecret;
        }
    });

    const requestWithToken = async (user, tokenRole = user.role) => {
        userModel.findById = () => ({
            select: async () => user,
        });
        const token = jwt.sign({ id: user._id, role: tokenRole }, secret);
        const response = {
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
        };
        const request = { headers: { token } };
        let nextCalled = false;
        await authMiddleware(request, response, () => {
            nextCalled = true;
        });
        return { requestUser: request.user, response, nextCalled };
    };

    const currentRestaurant = {
        _id: "507f1f77bcf86cd799439011",
        role: "restaurant",
        accountStatus: "active",
        platformAdminApproved: false,
    };
    const databaseRoleResult = await requestWithToken(currentRestaurant, "admin");
    assert.equal(databaseRoleResult.nextCalled, true);
    assert.equal(databaseRoleResult.requestUser.role, "restaurant");

    const suspendedResult = await requestWithToken({
        ...currentRestaurant,
        accountStatus: "suspended",
    });
    assert.equal(suspendedResult.response.statusCode, 403);
    assert.equal(suspendedResult.nextCalled, false);
});

test("invalid and expired tokens are rejected before user lookup", async (t) => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindById = userModel.findById;
    const secret = "auth-token-test-secret";
    process.env.JWT_SECRET = secret;
    userModel.findById = () => {
        throw new Error("User lookup should not run for invalid tokens.");
    };

    t.after(() => {
        userModel.findById = originalFindById;
        if (originalSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalSecret;
        }
    });

    const invokeToken = async (token) => {
        const response = {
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
        };
        let nextCalled = false;
        await authMiddleware({ headers: { token } }, response, () => {
            nextCalled = true;
        });
        return { response, nextCalled };
    };

    const invalid = await invokeToken("not-a-jwt");
    const expired = await invokeToken(jwt.sign(
        { id: "507f1f77bcf86cd799439011", role: "user" },
        secret,
        { expiresIn: -1 }
    ));
    const invalidId = await invokeToken(jwt.sign({ id: "not-an-object-id" }, secret));

    assert.equal(invalid.response.statusCode, 401);
    assert.equal(expired.response.statusCode, 401);
    assert.equal(invalidId.response.statusCode, 401);
    assert.equal(invalid.nextCalled, false);
    assert.equal(expired.nextCalled, false);
    assert.equal(invalidId.nextCalled, false);
});
