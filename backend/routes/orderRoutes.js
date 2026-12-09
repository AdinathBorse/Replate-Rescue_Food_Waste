import express from "express"
import authMiddleware from "../middleware/auth.js"
import { placeOrder, verifyOrder,userOrders, listOrders, updateStatus } from "../controllers/orderController.js"
import { customerOnly, restaurantOnly } from "../middleware/requireRole.js";

const orderRouter = express.Router();

orderRouter.post("/place",authMiddleware,customerOnly,placeOrder);
orderRouter.post("/verify",authMiddleware,customerOnly,verifyOrder);
orderRouter.post("/userorders",authMiddleware,customerOnly,userOrders);
orderRouter.get("/list", authMiddleware, restaurantOnly, listOrders);
orderRouter.post("/update", authMiddleware, restaurantOnly, updateStatus);
orderRouter.post("/status", authMiddleware, restaurantOnly, updateStatus);

export default orderRouter;