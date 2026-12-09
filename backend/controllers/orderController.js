import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";
import foodModel from "../models/foodModel.js";
import mongoose from "mongoose";
import { randomUUID } from "crypto";
import Stripe from "stripe"

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

const resolveFrontendUrl = (
    requestOrigin,
    configuredFrontendUrl = process.env.FRONTEND_URL || "http://localhost:5173"
) => {
    const configuredUrl = configuredFrontendUrl.replace(/\/$/, "");
    const configured = new URL(configuredUrl);
    if (!requestOrigin) return configuredUrl;

    let requested;
    try {
        requested = new URL(requestOrigin);
    } catch {
        return configuredUrl;
    }

    if (requested.origin !== requestOrigin) return configuredUrl;
    if (requested.origin === configured.origin) return configuredUrl;

    const isLoopbackAlias = loopbackHosts.has(requested.hostname)
        && loopbackHosts.has(configured.hostname)
        && requested.protocol === configured.protocol
        && requested.port === configured.port;

    return isLoopbackAlias
        ? `${requested.origin}${configuredUrl.slice(configured.origin.length)}`
        : configuredUrl;
};

const createPlaceOrderHandler = (stripeClient, orderStore, foodStore, userStore) => async (req, res) => {
    let groupId;
    let checkoutSessionCreated = false;
    try {
        const frontendUrl = resolveFrontendUrl(req.get("origin"));
        const cartItems = Array.isArray(req.body.items) ? req.body.items : [];

        // 1. read real food data (name, price, owner) from the database


        const foods = await foodStore.find({ _id: { $in: cartItems.map(i => i._id) } });
        const foodMap = {};
        foods.forEach(f => { foodMap[f._id.toString()] = f; });

        // 2. group cart items by the admin who added the food

        const groups = {};
        cartItems.forEach(item => {
            const food = foodMap[item._id];
            if (!food) return;
            const owner = food.adminId || "unassigned";
            if (!groups[owner]) groups[owner] = [];
            groups[owner].push({ _id: item._id, name: food.name, price: food.price, quantity: item.quantity });
        });
        if (Object.keys(groups).length === 0) {
            return res.json({ success: false, message: "Cart is empty" });
        }

        // 3. create one order per restaurant, all linked by one groupId

        groupId = randomUUID();
        const line_items = [];
        let firstOrderId = null;

        for (const ownerId of Object.keys(groups)) {
            const items = groups[ownerId];
            const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
            const admin = mongoose.isValidObjectId(ownerId) ? await userStore.findById(ownerId) : null;
            const restaurantName = admin ? admin.name : "Restaurant";

            const newOrder = new orderStore({
                userId: req.user.userId,
                adminId: ownerId,
                restaurantName: restaurantName,
                groupId: groupId,
                items: items,
                amount: subtotal + 50,
                address: req.body.address
            })
            await newOrder.save();
            if (!firstOrderId) firstOrderId = newOrder._id;

            items.forEach((item) => line_items.push({
                price_data: {
                    currency: "inr",
                    product_data: { name: item.name },
                    unit_amount: Math.round(item.price * 100 * 1)
                },
                quantity: item.quantity
            }));
            line_items.push({
                price_data: {
                    currency: "inr",
                    product_data: { name: "Delivery Charges (" + restaurantName + ")" },
                    unit_amount: 50 * 100 * 1
                },
                quantity: 1
            });
        }

        const session = await stripeClient.checkout.sessions.create({
            line_items: line_items,
            mode: 'payment',
            client_reference_id: groupId,
            metadata: {
                groupId,
                customerId: req.user.userId,
            },
            success_url: `${frontendUrl}/verify?orderId=${firstOrderId}&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${frontendUrl}/verify?orderId=${firstOrderId}&cancelled=true`
        })
        checkoutSessionCreated = true;

        const linkedOrders = await orderStore.updateMany(
            { groupId, userId: req.user.userId },
            { $set: { stripeSessionId: session.id } }
        );
        if (linkedOrders.matchedCount !== Object.keys(groups).length) {
            throw new Error("Could not link the Stripe session to every order.");
        }

        res.json({ success: true, session_url: session.url })
    } catch (error) {
        if (groupId && !checkoutSessionCreated) {
            try {
                await orderStore.deleteMany({ groupId, userId: req.user.userId });
            } catch (cleanupError) {
                console.error("Could not remove incomplete checkout orders:", cleanupError.name);
            }
        }
        console.error("Checkout session creation failed:", error.name);
        res.status(502).json({ success: false, message: "Could not start checkout" })
    }
};

const placeOrder = createPlaceOrderHandler(stripe, orderModel, foodModel, userModel);

const createVerifyOrderHandler = (stripeClient, orderStore, userStore) => async (req, res) => {
    const { orderId, sessionId: suppliedSessionId } = req.body || {};
    const userId = req.user?.userId;

    if (!userId) {
        return res.status(401).json({ success: false, message: "Not Authorized. Login Again" });
    }
    if (
        !mongoose.isValidObjectId(orderId)
        || (suppliedSessionId !== undefined
            && (typeof suppliedSessionId !== "string" || !suppliedSessionId.startsWith("cs_")))
    ) {
        return res.status(400).json({ success: false, message: "A valid order ID and optional Stripe session ID are required" });
    }

    try {
        const order = await orderStore.findById(orderId);
        if (!order) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (order.userId !== userId) {
            return res.status(403).json({ success: false, message: "Not your order" });
        }
        const sessionId = order.stripeSessionId;
        if (!order.groupId || typeof sessionId !== "string" || !sessionId.startsWith("cs_")) {
            return res.status(403).json({ success: false, message: "Order has no valid Stripe session" });
        }
        if (suppliedSessionId && suppliedSessionId !== sessionId) {
            return res.status(403).json({ success: false, message: "Stripe session does not match this order" });
        }

        const groupFilter = { groupId: order.groupId, userId };
        const groupOrders = await orderStore.find(groupFilter);
        if (
            groupOrders.length === 0
            || groupOrders.some((groupOrder) => groupOrder.stripeSessionId !== sessionId)
        ) {
            return res.status(403).json({ success: false, message: "Stripe session does not match this order group" });
        }

        const session = await stripeClient.checkout.sessions.retrieve(sessionId);
        if (
            session.id !== sessionId
            || session.mode !== "payment"
            || session.client_reference_id !== order.groupId
            || session.metadata?.groupId !== order.groupId
            || session.metadata?.customerId !== userId
        ) {
            return res.status(403).json({ success: false, message: "Stripe session does not match this order" });
        }
        if (session.status !== "complete" || session.payment_status !== "paid") {
            return res.status(409).json({ success: false, message: "Payment has not been completed" });
        }

        const result = await orderStore.updateMany(
            { ...groupFilter, stripeSessionId: sessionId },
            { $set: { payment: true } }
        );
        if (result.matchedCount !== groupOrders.length) {
            return res.status(409).json({ success: false, message: "Order group could not be verified" });
        }

        try {
            await userStore.findByIdAndUpdate(userId, { cartData: {} });
        } catch (error) {
            console.error("Could not clear cart after verified payment:", error.name);
            return res.status(500).json({ success: false, message: "Payment verified but cart could not be cleared" });
        }
        return res.json({ success: true, message: "Paid" });
    } catch (error) {
        console.error("Stripe payment verification failed:", error.name);
        return res.status(502).json({ success: false, message: "Could not verify payment status" });
    }
};

const verifyOrder = createVerifyOrderHandler(stripe, orderModel, userModel);

//user orders for frontend (all restaurants)

const userOrders = async (req, res) => {
    try {
        const userId = req.user && req.user.userId;
        const orders = await orderModel.find({ userId, payment: true });
        res.json({ success: true, data: orders })
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: "Error" })
    }
}

//listing orders for admin panel: only this admin's paid orders
const listOrders = async (req, res) => {
    try {
        const orders = await orderModel.find({ adminId: req.user.userId, payment: true }).sort({ _id: -1 });
        res.json({ success: true, data: orders })
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: "Error" })
    }
}

//api for updating order status: only the owner admin
const updateStatus = async (req, res) => {
    try {
        const order = await orderModel.findById(req.body.orderId);
        if (!order || order.adminId !== req.user.userId) {
            return res.json({ success: false, message: "Not your order" });
        }
        await orderModel.findByIdAndUpdate(req.body.orderId, { status: req.body.status });
        res.json({ success: true, message: "Status Updated" })
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: "Error" })
    }
}

export { placeOrder, verifyOrder, createPlaceOrderHandler, createVerifyOrderHandler, resolveFrontendUrl, userOrders, listOrders, updateStatus };