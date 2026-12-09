import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendDirectory, ".env") });

const args = process.argv.slice(2);
const applyChanges = args.includes("--apply");
const dryRun = args.includes("--dry-run") || !applyChanges;
const confirmedIdsArgument = args.find((argument) => argument.startsWith("--confirmed-ids="));

if (args.includes("--help")) {
    console.log("Usage:");
    console.log("  node scripts/migrateRestaurantRoles.js --dry-run");
    console.log("  node scripts/migrateRestaurantRoles.js --apply --confirmed-ids=<id1,id2>");
    console.log("The default mode is a dry run. Apply mode only changes explicitly confirmed IDs.");
    process.exit(0);
}

if (applyChanges === dryRun || args.some((argument) =>
    !["--apply", "--dry-run"].includes(argument) && !argument.startsWith("--confirmed-ids=")
)) {
    console.error("Choose either --dry-run or --apply with --confirmed-ids=<id1,id2>.");
    process.exitCode = 1;
} else if (applyChanges && !confirmedIdsArgument) {
    console.error("Apply mode requires explicit --confirmed-ids=<id1,id2>.");
    process.exitCode = 1;
} else if (!applyChanges && confirmedIdsArgument) {
    console.error("--confirmed-ids can only be used with --apply.");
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
        const legacyAdmins = await users.find(
            { role: "admin" },
            { projection: { _id: 1, platformAdminApproved: 1 } }
        ).toArray();
        const legacyIds = legacyAdmins.map((account) => account._id.toString());

        const getOwnershipCounts = async (collection) => {
            if (legacyIds.length === 0) return new Map();
            const counts = await collection.aggregate([
                { $match: { adminId: { $in: legacyIds } } },
                { $group: { _id: "$adminId", count: { $sum: 1 } } },
            ]).toArray();
            return new Map(counts.map((entry) => [entry._id, entry.count]));
        };

        const foodCounts = await getOwnershipCounts(foods);
        const orderCounts = await getOwnershipCounts(orders);
        const candidates = legacyAdmins.map((account) => {
            const id = account._id.toString();
            const foodCount = foodCounts.get(id) || 0;
            const orderCount = orderCounts.get(id) || 0;
            let reviewStatus = "ambiguous: no food/order ownership evidence";

            if (account.platformAdminApproved === true) {
                reviewStatus = "protected: provisioned platform administrator";
            } else if (foodCount > 0 || orderCount > 0) {
                reviewStatus = "ownership evidence found; confirm account identity before applying";
            }

            return { id, foodCount, orderCount, reviewStatus };
        });

        console.log("Existing restaurant-role accounts:", await users.countDocuments({ role: "restaurant" }));
        console.log("Legacy admin accounts (IDs are for local review only):");
        if (candidates.length) {
            console.table(candidates);
        } else {
            console.log("No legacy admin accounts found.");
        }

        if (applyChanges) {
            const confirmedIds = confirmedIdsArgument
                .slice("--confirmed-ids=".length)
                .split(",")
                .map((id) => id.trim())
                .filter(Boolean);

            if (
                confirmedIds.length === 0
                || new Set(confirmedIds).size !== confirmedIds.length
                || confirmedIds.some((id) => !mongoose.isValidObjectId(id))
            ) {
                throw new Error("Provide a non-empty, unique list of valid confirmed account IDs.");
            }

            const objectIds = confirmedIds.map((id) => new mongoose.Types.ObjectId(id));
            const selectedAccounts = await users.find(
                { _id: { $in: objectIds } },
                { projection: { _id: 1, role: 1, platformAdminApproved: 1 } }
            ).toArray();
            const selectedById = new Map(
                selectedAccounts.map((account) => [account._id.toString(), account])
            );

            for (const id of confirmedIds) {
                const account = selectedById.get(id);
                if (!account) {
                    throw new Error("A confirmed ID does not match an existing account.");
                }
                if (
                    account.role !== "restaurant"
                    && (account.role !== "admin" || account.platformAdminApproved === true)
                ) {
                    throw new Error("A confirmed ID is not an eligible legacy restaurant account.");
                }
            }

            let migratedCount = 0;
            let alreadyMigratedCount = 0;
            for (const id of confirmedIds) {
                const account = selectedById.get(id);
                if (account.role === "restaurant") {
                    alreadyMigratedCount += 1;
                    continue;
                }

                const result = await users.updateOne(
                    { _id: account._id, role: "admin", platformAdminApproved: { $ne: true } },
                    { $set: { role: "restaurant" } }
                );
                if (result.modifiedCount !== 1) {
                    throw new Error("A confirmed account changed during migration; rerun the dry run.");
                }
                migratedCount += 1;
            }

            console.log(`Restaurant roles updated: ${migratedCount}`);
            console.log(`Already migrated (no change): ${alreadyMigratedCount}`);
        } else {
            console.log("Dry run only. No database records were changed.");
        }
    } catch (error) {
        const message = error.name === "Error" ? error.message : "Database operation failed.";
        console.error("Restaurant-role migration failed:", message);
        process.exitCode = 1;
    } finally {
        if (mongoose.connection.readyState === 1) {
            await mongoose.disconnect();
        }
    }
}
