import express from "express"
import { addToCart,removeFromCart,getCart } from "../controllers/cartController.js"
import authMiddleware from "../middleware/auth.js"
import { customerOnly } from "../middleware/requireRole.js"

const cartRouter = express.Router();

cartRouter.post("/add",authMiddleware,customerOnly,addToCart)
cartRouter.post("/remove",authMiddleware,customerOnly,removeFromCart)
cartRouter.post("/get",authMiddleware,customerOnly,getCart)

export default cartRouter;