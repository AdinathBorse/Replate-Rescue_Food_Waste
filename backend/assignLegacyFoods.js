import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";
import userModel from "./models/userModel.js";
import foodModel from "./models/foodModel.js";
import orderModel from "./models/orderModel.js";

const backendDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(backendDirectory, ".env") });

const email = process.argv[2]?.trim();
const assignAllFoods = process.argv[3] === "--all";
if (!email) {
    console.error("Usage: node assignLegacyFoods.js <admin-email> [--all]");
    process.exitCode = 1;
} else if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI is missing from backend/.env.");
    process.exitCode = 1;
} else {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        const escapedEmail = email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const account = await userModel.findOne({
            email: { $regex: `^${escapedEmail}$`, $options: "i" },
        });

        if (!account) {
            console.error(`No account found for ${email}. Register an admin account first.`);
            process.exitCode = 1;
        } else if (account.role !== "admin") {
            console.error(`${email} is registered as a regular user, not an admin.`);
            process.exitCode = 1;
        } else {
            const result = await foodModel.updateMany(
                assignAllFoods
                    ? {}
                    : { adminId: { $in: [null, ""] } },
                { adminId: account._id.toString() }
            );
            console.log("Foods matched:", result.matchedCount);
            console.log("Food ownerships changed:", result.modifiedCount);

            if (assignAllFoods) {
                console.warn("Order ownership migration skipped with --all because food ownership is ambiguous.");
            } else {
                const legacyOrders = await orderModel.find({
                    adminId: { $in: [null, "", "unassigned"] },
                });
                const itemIds = [
                    ...new Set(
                        legacyOrders.flatMap((order) =>
                            Array.isArray(order.items)
                                ? order.items
                                    .map((item) => item?._id?.toString())
                                    .filter((id) => mongoose.isValidObjectId(id))
                                : []
                        )
                    ),
                ];
                const foods = await foodModel.find({ _id: { $in: itemIds } }).select("_id adminId");
                const ownersByFoodId = new Map(
                    foods.map((food) => [food._id.toString(), food.adminId])
                );
                const orderIds = legacyOrders
                    .filter((order) => {
                        const ids = Array.isArray(order.items)
                            ? order.items.map((item) => item?._id?.toString())
                            : [];
                        if (!ids.length || ids.some((id) => !mongoose.isValidObjectId(id))) {
                            return false;
                        }
                        return ids.every((id) => ownersByFoodId.get(id) === account._id.toString());
                    })
                    .map((order) => order._id);

                const orderResult = orderIds.length
                    ? await orderModel.updateMany(
                        { _id: { $in: orderIds }, adminId: { $in: [null, "", "unassigned"] } },
                        { adminId: account._id.toString(), restaurantName: account.name }
                    )
                    : { matchedCount: 0, modifiedCount: 0 };
                console.log("Legacy orders assigned:", orderResult.modifiedCount);
            }
        }
    } catch (error) {
        console.error("Failed to assign legacy foods:", error);
        process.exitCode = 1;
    } finally {
        if (mongoose.connection.readyState === 1) {
            await mongoose.disconnect();
        }
    }
}