import express from "express";
import authMiddleware from "../middleware/auth.js";
import { platformAdminOnly } from "../middleware/requireRole.js";
import {
    approveNgo,
    getNgo,
    listNgos,
    rejectNgo,
} from "../controllers/ngoVerificationController.js";

const ngoAdminRouter = express.Router();

ngoAdminRouter.use(authMiddleware, platformAdminOnly);
ngoAdminRouter.get("/", listNgos);
ngoAdminRouter.get("/:ngoId", getNgo);
ngoAdminRouter.patch("/:ngoId/approve", approveNgo);
ngoAdminRouter.patch("/:ngoId/reject", rejectNgo);

export default ngoAdminRouter;
