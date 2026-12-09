import express from "express";
import {addFood,listFood,listMyFood,removeFood,getMysteryBags} from "../controllers/foodController.js";
import authMiddleware from "../middleware/auth.js";
import { restaurantOnly } from "../middleware/requireRole.js";
import foodImageUpload from "../middleware/foodImageUpload.js";


const foodRouter = express.Router();

foodRouter.post("/add", authMiddleware, restaurantOnly, foodImageUpload, addFood);
foodRouter.get("/list", listFood);                                   // public, customers need it
foodRouter.get("/myfoods", authMiddleware, restaurantOnly, listMyFood);
foodRouter.get("/mystery-bags", getMysteryBags);
foodRouter.post("/remove", authMiddleware, restaurantOnly, removeFood);




export default foodRouter;
