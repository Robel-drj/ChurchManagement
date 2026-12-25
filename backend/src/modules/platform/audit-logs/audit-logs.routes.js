import { Router } from "express";
import { getAuditLogs } from "./audit-logs.controller.js";

const router = Router();
router.get("/audit-logs", getAuditLogs);
export default router;
