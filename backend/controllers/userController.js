import userModel from "../models/userModel.js";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import validator from "validator";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const uploadsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../uploads");

const createToken = (id, role) => {
    return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: "7d" });
}

//login (same endpoint for customers and admins)
const loginUser = async (req, res) => {
    const { email, password } = req.body;
    try {
        const user = await userModel.findOne({ email });
        if (!user) {
            return res.status(401).json({ success: false, message: "Invalid Credentials" })
        }
        if (typeof password !== "string") {
            return res.status(401).json({ success: false, message: "Invalid Credentials" });
        }
        const isMatch = await bcrypt.compare(password, user.password)
        if (!isMatch) {
            return res.status(401).json({ success: false, message: "Invalid Credentials" })
        }
        if ((user.accountStatus ?? "active") !== "active") {
            return res.status(403).json({ success: false, message: "Account is blocked or suspended" });
        }
        const role = user.role ?? "user";
        if (!["user", "restaurant", "ngo", "admin"].includes(role)) {
            return res.status(403).json({ success: false, message: "Account role is not authorized" });
        }
        const token = createToken(user._id, role);
        res.json({
            success: true,
            message: "User login successfully",
            token,
            role,
            name: user.name,
            profileImage: user.profileImage,
        });
    } catch (error) {
        console.error("Login failed:", error.name);
        res.status(500).json({ success: false, message: "Could not log in" });
    }
}

// Registration callers provide a fixed role; request-body roles are ignored.
const createAccount = async (req, res, role) => {
    const { name, password, email } = req.body;
    try {
        if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
            return res.status(400).json({ success: false, message: "Name, email, and password are required" });
        }
        const exists = await userModel.findOne({ email });
        if (exists) {
            return res.status(409).json({ success: false, message: "User already exists" });
        }
        if (!validator.isEmail(email)) {
            return res.status(400).json({ success: false, message: "Invalid email" });
        }
        if (password.length < 8) {
            return res.status(400).json({ success: false, message: "Password must be at least 8 characters long" });
        }
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const newUser = new userModel({
            name,
            email,
            password: hashedPassword,
            role,
            ...(role === "restaurant" ? { restaurantApprovalStatus: "pending" } : {}),
            ...(role === "ngo" ? { ngoVerificationStatus: "pending" } : {}),
        });
        const user = await newUser.save();
        const accountRole = user.role ?? role;
        const token = createToken(user._id, accountRole);
        res.json({
            success: true,
            message: "User registered successfully",
            token,
            role: accountRole,
            name: user.name,
            profileImage: user.profileImage,
            ...(role === "ngo" ? { ngoVerificationStatus: user.ngoVerificationStatus } : {}),
        });
    } catch (error) {
        if (role === "ngo" && error.code === 11000) {
            return res.status(409).json({ success: false, message: "User already exists" });
        }
        console.error("Registration failed:", error.name);
        res.status(500).json({ success: false, message: "Could not register account" });
    }
}

const registerUser = (req, res) => createAccount(req, res, "user");

const registerRestaurant = (req, res) => createAccount(req, res, "restaurant");

const registerNgo = (req, res) => createAccount(req, res, "ngo");

const updateAdminProfileImage = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: "Choose an image to upload." });
    }

    try {
        const restaurant = await userModel.findOneAndUpdate(
            { _id: req.user.userId, role: "restaurant" },
            { profileImage: req.file.filename },
            { new: true }
        );

        if (!restaurant) {
            await fs.unlink(req.file.path);
            return res.status(404).json({ success: false, message: "Restaurant account not found." });
        }

        if (
            restaurant.profileImage?.startsWith("admin-profile-")
            && restaurant.profileImage !== req.file.filename
        ) {
            const previousImagePath = path.join(uploadsDirectory, path.basename(restaurant.profileImage));
            await fs.unlink(previousImagePath).catch((error) => {
                if (error.code !== "ENOENT") {
                    console.error("Could not remove previous admin profile image:", error);
                }
            });
        }

        return res.json({
            success: true,
            message: "Profile image updated.",
            profileImage: restaurant.profileImage,
        });
    } catch (error) {
        await fs.unlink(req.file.path).catch((cleanupError) => {
            if (cleanupError.code !== "ENOENT") {
                console.error("Could not remove failed profile image upload:", cleanupError);
            }
        });
        console.error("Could not update admin profile image:", error);
        return res.status(500).json({ success: false, message: "Could not update profile image." });
    }
}

export { loginUser, registerUser, registerRestaurant, registerNgo, updateAdminProfileImage };