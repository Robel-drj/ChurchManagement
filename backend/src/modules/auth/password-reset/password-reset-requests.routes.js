import { Router } from "express";

import { authenticate } from "../../../middleware/authenticate.js";
import {
  requireChurchPermission,
} from "../../../middleware/requireChurchPermission.js";
import { requireChurchAdmin } from "../../../middleware/requireChurchAdmin.js";
import * as controller from "./password-reset-requests.controller.js";

const router = Router();

// Church-side request list, mounted in app.js under /api/churches, so
// the public paths are /api/churches/:churchId/password-reset-requests.
// Only the church admin can change/reset a member's password.
// requireChurchPermission verifies active membership (and rejects the
// platform super_admin before any lookup); requireChurchAdmin then
// denies secretary and every other role, even with members.update.
const guard = [
  authenticate,
  requireChurchPermission("members.update"),
  requireChurchAdmin,
];

router.get("/:churchId/password-reset-requests", ...guard, controller.listPasswordResetRequests);
router.post("/:churchId/password-reset-requests/:id/approve", ...guard, controller.approvePasswordResetRequest);
router.post("/:churchId/password-reset-requests/:id/reject", ...guard, controller.rejectPasswordResetRequest);

export default router;
