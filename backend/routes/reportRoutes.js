import express from "express";
import authMiddleware from "../middleware/auth.js";
import { restaurantOnly } from "../middleware/requireRole.js";
import { getReport } from "../controllers/reportController.js";

const reportRouter = express.Router();

reportRouter.get("/summary", authMiddleware, restaurantOnly, getReport);

export default reportRouter;
