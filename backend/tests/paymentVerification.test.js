import assert from "node:assert/strict";
import test from "node:test";

const originalStripeKey = process.env.STRIPE_SECRET_KEY;
process.env.STRIPE_SECRET_KEY = "sk_test_unit_test_only";
const {
    createPlaceOrderHandler,
    createVerifyOrderHandler,
    resolveFrontendUrl,
} = await import("../controllers/orderController.js");
if (originalStripeKey === undefined) {
    delete process.env.STRIPE_SECRET_KEY;
} else {
    process.env.STRIPE_SECRET_KEY = originalStripeKey;
}

const orderId = "507f1f77bcf86cd799439011";
const userId = "customer-1";
const groupId = "group-123";
const sessionId = "cs_test_checkout_123";

test("checkout preserves the configured frontend origin", () => {
    assert.equal(
        resolveFrontendUrl("http://localhost:5173", "http://localhost:5173"),
        "http://localhost:5173"
    );
});

test("checkout preserves an equivalent local loopback origin", () => {
    assert.equal(
        resolveFrontendUrl("http://127.0.0.1:5173", "http://localhost:5173"),
        "http://127.0.0.1:5173"
    );
});

test("checkout ignores an untrusted frontend origin", () => {
    assert.equal(
        resolveFrontendUrl("https://attacker.example", "http://localhost:5173"),
        "http://localhost:5173"
    );
});

const makeOrder = (overrides = {}) => ({
    _id: orderId,
    userId,
    groupId,
    stripeSessionId: sessionId,
    payment: false,
    ...overrides,
});

const makeSession = (overrides = {}) => ({
    id: sessionId,
    mode: "payment",
    client_reference_id: groupId,
    metadata: { groupId, customerId: userId },
    status: "complete",
    payment_status: "paid",
    currency: "inr",
    ...overrides,
});

test("a failed Stripe checkout keeps the customer's cart and removes its unpaid order", async () => {
    const calls = { saves: 0, deletes: [], cartUpdates: 0 };
    class OrderStore {
        constructor(order) {
            Object.assign(this, order);
            this._id = orderId;
        }
        async save() {
            calls.saves += 1;
        }
        static async updateMany() {
            return { matchedCount: 1 };
        }
        static async deleteMany(filter) {
            calls.deletes.push(filter);
        }
    }

    const handler = createPlaceOrderHandler(
        { checkout: { sessions: { create: async () => { throw new Error("Stripe unavailable"); } } } },
        OrderStore,
        { find: async () => [{ _id: "food-1", name: "Meal", price: 100, adminId: "" }] },
        {
            findByIdAndUpdate: async () => { calls.cartUpdates += 1; },
        }
    );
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

    await handler({
        body: { items: [{ _id: "food-1", quantity: 1 }], address: {} },
        user: { userId },
        get: () => "http://localhost:5173",
    }, response);

    assert.equal(response.statusCode, 502);
    assert.equal(response.body.success, false);
    assert.equal(calls.saves, 1);
    assert.equal(calls.cartUpdates, 0);
    assert.equal(calls.deletes.length, 1);
    assert.equal(calls.deletes[0].userId, userId);
    assert.equal(typeof calls.deletes[0]?.groupId, "string");
});

test("a successful checkout links the Stripe session without clearing the cart before payment", async () => {
    const calls = [];
    class OrderStore {
        constructor(order) {
            Object.assign(this, order);
            this._id = orderId;
        }
        async save() {
            calls.push("order-saved");
        }
        static async updateMany() {
            calls.push("orders-linked");
            return { matchedCount: 1 };
        }
    }

    const handler = createPlaceOrderHandler(
        {
            checkout: {
                sessions: {
                    create: async () => {
                        calls.push("stripe-session-created");
                        return { id: sessionId, url: "https://checkout.example.test/session" };
                    },
                },
            },
        },
        OrderStore,
        { find: async () => [{ _id: "food-1", name: "Meal", price: 100, adminId: "" }] },
        {
            findByIdAndUpdate: async () => { calls.push("cart-cleared"); },
        }
    );
    const response = {
        body: null,
        json(body) {
            this.body = body;
            return this;
        },
    };

    await handler({
        body: { items: [{ _id: "food-1", quantity: 1 }], address: {} },
        user: { userId },
        get: () => "http://localhost:5173",
    }, response);

    assert.equal(response.body.success, true);
    assert.deepEqual(calls, ["order-saved", "stripe-session-created", "orders-linked"]);
});

const makeHarness = ({ order = makeOrder(), groupOrders = [order], session = makeSession() } = {}) => {
    const calls = { retrieve: 0, updates: [], deletes: 0, cartUpdates: [] };
    const orderStore = {
        findById: async () => order,
        find: async () => groupOrders,
        updateMany: async (filter, update) => {
            calls.updates.push({ filter, update });
            return { matchedCount: groupOrders.length };
        },
        deleteMany: async () => {
            calls.deletes += 1;
        },
    };
    const stripeClient = {
        checkout: {
            sessions: {
                retrieve: async (requestedSessionId) => {
                    calls.retrieve += 1;
                    assert.equal(requestedSessionId, sessionId);
                    return session;
                },
            },
        },
    };
    const userStore = {
        findByIdAndUpdate: async (customerId, update) => {
            calls.cartUpdates.push({ customerId, update });
        },
    };
    const handler = createVerifyOrderHandler(stripeClient, orderStore, userStore);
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

    return {
        calls,
        handler,
        response,
        request: { body: { orderId, sessionId, success: true }, user: { userId } },
    };
};

test("verification can recover the Stripe session from the authenticated customer's order", async () => {
    const harness = makeHarness();
    harness.request.body = { orderId };

    await harness.handler(harness.request, harness.response);

    assert.equal(harness.response.statusCode, 200);
    assert.equal(harness.calls.retrieve, 1);
    assert.equal(harness.calls.updates.length, 1);
    assert.equal(harness.calls.deletes, 0);
    assert.deepEqual(harness.calls.cartUpdates, [{ customerId: userId, update: { cartData: {} } }]);
});

test("verification rejects an order without a stored Stripe session", async () => {
    const harness = makeHarness({ order: makeOrder({ stripeSessionId: "" }) });
    harness.request.body = { orderId };

    await harness.handler(harness.request, harness.response);

    assert.equal(harness.response.statusCode, 403);
    assert.equal(harness.calls.retrieve, 0);
    assert.equal(harness.calls.updates.length, 0);
});

test("verification rejects a client-supplied session that differs from the stored session", async () => {
    const harness = makeHarness();
    harness.request.body = { orderId, sessionId: "cs_test_another_session" };

    await harness.handler(harness.request, harness.response);

    assert.equal(harness.response.statusCode, 403);
    assert.equal(harness.calls.retrieve, 0);
    assert.equal(harness.calls.updates.length, 0);
});

test("verification trusts Stripe payment status, not the frontend success value", async () => {
    const harness = makeHarness({
        session: makeSession({ status: "open", payment_status: "unpaid" }),
    });

    await harness.handler(harness.request, harness.response);

    assert.equal(harness.response.statusCode, 409);
    assert.equal(harness.calls.retrieve, 1);
    assert.equal(harness.calls.updates.length, 0);
    assert.equal(harness.calls.deletes, 0);
});

test("a verified paid Stripe session updates only its owned order group", async () => {
    const secondOrder = makeOrder({ _id: "507f1f77bcf86cd799439012" });
    const harness = makeHarness({ groupOrders: [makeOrder(), secondOrder] });

    await harness.handler(harness.request, harness.response);

    assert.equal(harness.response.statusCode, 200);
    assert.equal(harness.response.body.success, true);
    assert.deepEqual(harness.calls.updates, [{
        filter: { groupId, userId, stripeSessionId: sessionId },
        update: { $set: { payment: true } },
    }]);
    assert.equal(harness.calls.cartUpdates.length, 1);
    assert.equal(harness.calls.deletes, 0);
});

test("a customer cannot verify another customer's order", async () => {
    const harness = makeHarness({ order: makeOrder({ userId: "another-customer" }) });

    await harness.handler(harness.request, harness.response);

    assert.equal(harness.response.statusCode, 403);
    assert.equal(harness.calls.retrieve, 0);
    assert.equal(harness.calls.updates.length, 0);
    assert.equal(harness.calls.deletes, 0);
});

test("a cancelled or expired unpaid session does not update or delete orders", async () => {
    const harness = makeHarness({
        session: makeSession({ status: "expired", payment_status: "unpaid" }),
    });

    await harness.handler(harness.request, harness.response);

    assert.equal(harness.response.statusCode, 409);
    assert.equal(harness.calls.updates.length, 0);
    assert.equal(harness.calls.deletes, 0);
});
