import { Router } from "express";
import {
  getDashboardSummary,
  getNeedsAttentionHandler,
  getOverview,
} from "./overview.controller.js";

const router = Router();
router.get("/dashboard-summary", getDashboardSummary);
router.get("/overview", getOverview);
router.get("/needs-attention", getNeedsAttentionHandler);
export default router;
