import bcrypt from "bcrypt";
import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";
import validator from "validator";
import userModel from "../models/userModel.js";

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendDirectory, ".env") });

const args = process.argv.slice(2);
const confirmed = args.includes("--confirm-create");
const nameArgument = args.find((argument) => argument.startsWith("--name="));
const emailArgument = args.find((argument) => argument.startsWith("--email="));
const name = nameArgument?.slice("--name=".length).trim();
const email = emailArgument?.slice("--email=".length).trim();
const password = process.env.PLATFORM_ADMIN_PASSWORD;

if (args.includes("--help")) {
    console.log("Usage: set PLATFORM_ADMIN_PASSWORD securely, then run:");
    console.log('  node scripts/createPlatformAdmin.js --confirm-create --name="Name" --email="admin@example.com"');
    console.log("This is a local CLI operation; there is no public platform-admin registration route.");
    process.exit(0);
} else if (
    args.some((argument) =>
        !["--confirm-create"].includes(argument)
        && !argument.startsWith("--name=")
        && !argument.startsWith("--email=")
    )
    || !confirmed
    || !name
    || !email
    || !validator.isEmail(email)
    || typeof password !== "string"
    || password.length < 8
    || !process.env.MONGODB_URI
) {
    console.error("Creation was not started. Provide --confirm-create, a name, a valid email, and a secure PLATFORM_ADMIN_PASSWORD of at least 8 characters.");
    process.exitCode = 1;
} else {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        const existingAccount = await userModel.findOne({ email });
        if (existingAccount) {
            throw new Error("An account already exists for that email.");
        }

        const passwordHash = await bcrypt.hash(password, 10);
        await userModel.create({
            name,
            email,
            password: passwordHash,
            role: "admin",
            accountStatus: "active",
            platformAdminApproved: true,
        });
        console.log("Platform administrator created.");
    } catch (error) {
        const message = error.name === "Error" ? error.message : "Database operation failed.";
        console.error("Platform administrator creation failed:", message);
        process.exitCode = 1;
    } finally {
        if (mongoose.connection.readyState === 1) {
            await mongoose.disconnect();
        }
    }
}
