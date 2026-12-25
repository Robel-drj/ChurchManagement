import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireSuperAdmin } from "../../middleware/requireSuperAdmin.js";
import overviewRoutes from "./overview/overview.routes.js";
import churchesRoutes from "./churches/churches.routes.js";
import invitationsRoutes from "./invitations/invitations.routes.js";
import announcementsRoutes from "./announcements/announcements.routes.js";
import subscriptionsRoutes from "./subscriptions/subscriptions.routes.js";
import reportsRoutes from "./reports/reports.routes.js";
import auditLogsRoutes from "./audit-logs/audit-logs.routes.js";
import securityRoutes from "./security/security.routes.js";
import systemStatusRoutes from "./system-status/system-status.routes.js";

const router = Router();

// Every platform route requires Platform Administrator access.
// Feature routers keep the exact public paths mounted under /api/platform.
router.use(authenticate, requireSuperAdmin);
router.use(overviewRoutes);
router.use(churchesRoutes);
router.use(invitationsRoutes);
router.use(announcementsRoutes);
router.use(subscriptionsRoutes);
router.use(reportsRoutes);
router.use(auditLogsRoutes);
router.use(securityRoutes);
router.use(systemStatusRoutes);

export default router;
