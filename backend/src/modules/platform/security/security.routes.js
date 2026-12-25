import { Router } from "express";
import {
  getSecurityOverviewHandler,
  revokeOtherSessionsHandler,
  revokeSessionHandler,
} from "./security.controller.js";

const router = Router();
router.get("/security/overview", getSecurityOverviewHandler);
router.post("/security/sessions/revoke-others", revokeOtherSessionsHandler);
router.post("/security/sessions/:sessionId/revoke", revokeSessionHandler);
export default router;
