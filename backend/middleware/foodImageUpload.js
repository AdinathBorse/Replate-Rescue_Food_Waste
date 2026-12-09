import { randomUUID } from "node:crypto";
import multer from "multer";

const extensionByMimeType = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
};

export const createFoodImageUpload = (destination = "uploads") => {
    const storage = multer.diskStorage({
        destination,
        filename: (_req, file, callback) => {
            callback(null, `${randomUUID()}${extensionByMimeType[file.mimetype]}`);
        },
    });

    const upload = multer({
        storage,
        limits: { fileSize: 5 * 1024 * 1024 },
        fileFilter: (_req, file, callback) => {
            if (!Object.hasOwn(extensionByMimeType, file.mimetype)) {
                const error = new Error("Food image must be a JPEG, PNG, or WebP file.");
                error.code = "INVALID_FILE_TYPE";
                return callback(error);
            }
            callback(null, true);
        },
    });

    return (req, res, next) => {
        upload.single("image")(req, res, (error) => {
            if (error) {
                if (error.code === "INVALID_FILE_TYPE") {
                    return res.status(415).json({ success: false, message: error.message });
                }
                if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
                    return res.status(413).json({
                        success: false,
                        message: "Food image must be 5 MB or smaller.",
                    });
                }
                if (error instanceof multer.MulterError) {
                    return res.status(400).json({ success: false, message: "Invalid food image upload." });
                }
                console.error("Food image upload failed:", error.name);
                return res.status(500).json({ success: false, message: "Could not upload food image." });
            }
            if (!req.file) {
                return res.status(400).json({ success: false, message: "Choose a food image to upload." });
            }
            next();
        });
    };
};

const foodImageUpload = createFoodImageUpload();

export default foodImageUpload;
