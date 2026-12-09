import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendDirectory, ".env") });

if (process.argv.slice(2).some((argument) => argument !== "--dry-run")) {
    console.error("This read-only report accepts no arguments other than --dry-run.");
    process.exitCode = 1;
} else if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI is missing from backend/.env.");
    process.exitCode = 1;
} else {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        const users = mongoose.connection.collection("users");
        const foods = mongoose.connection.collection("foods");
        const orders = mongoose.connection.collection("orders");
        const accounts = await users.find(
            { role: { $in: ["restaurant", "admin"] } },
            {
                projection: {
                    _id: 1,
                    role: 1,
                    accountStatus: 1,
                    platformAdminApproved: 1,
                    restaurantApprovalStatus: 1,
                },
            }
        ).toArray();
        const ids = accounts.map((account) => account._id.toString());

        const getOwnershipCounts = async (collection) => {
            if (ids.length === 0) return new Map();
            const counts = await collection.aggregate([
                { $match: { adminId: { $in: ids } } },
                { $group: { _id: "$adminId", count: { $sum: 1 } } },
            ]).toArray();
            return new Map(counts.map(({ _id, count }) => [_id, count]));
        };

        const [foodCounts, orderCounts] = await Promise.all([
            getOwnershipCounts(foods),
            getOwnershipCounts(orders),
        ]);
        const report = accounts.map((account) => {
            const id = account._id.toString();
            const foodCount = foodCounts.get(id) || 0;
            const orderCount = orderCounts.get(id) || 0;
            const platformAdmin = account.role === "admin" && account.platformAdminApproved === true;
            let review = "ambiguous: no food/order ownership evidence";
            if (platformAdmin) {
                review = "platform administrator; not a restaurant candidate";
            } else if (foodCount > 0 || orderCount > 0) {
                review = account.role === "admin"
                    ? "ownership evidence found; verify identity and restaurant role before approval"
                    : "ownership evidence found; confirm account identity before approval";
            }

            return {
                id,
                role: account.role,
                accountStatus: account.accountStatus || "active",
                approvalStatus: account.role === "restaurant"
                    ? account.restaurantApprovalStatus || "pending (not explicitly reviewed)"
                    : "not applicable until confirmed as a restaurant",
                foodCount,
                orderCount,
                review,
            };
        });

        console.log("Read-only restaurant ownership review. No database records were changed.");
        if (report.length > 0) {
            console.table(report);
        } else {
            console.log("No restaurant or legacy admin accounts found.");
        }
        console.log(`Accounts reviewed: ${report.length}`);
        console.log("Ownership evidence does not approve an account; verify identity manually.");
    } catch (error) {
        console.error("Restaurant approval review failed:", error.name);
        process.exitCode = 1;
    } finally {
        if (mongoose.connection.readyState === 1) {
            await mongoose.disconnect();
        }
    }
}
