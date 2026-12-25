import { Router } from "express";
import { getSystemStatusHandler } from "./system-status.controller.js";

const router = Router();
router.get("/system-status", getSystemStatusHandler);
export default router;
