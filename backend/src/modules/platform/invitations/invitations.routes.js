import { Router } from "express";
import {
  createInvitation,
  getInvitations,
  regenerateInvitation,
  revokeInvitation,
} from "./invitation.controller.js";
import { getGlobalInvitations } from "./global-invitations.controller.js";

const router = Router();
router.post("/churches/:churchId/invitations", createInvitation);
router.get("/churches/:churchId/invitations", getInvitations);
router.post(
  "/churches/:churchId/invitations/:invitationId/regenerate",
  regenerateInvitation
);
router.post(
  "/churches/:churchId/invitations/:invitationId/revoke",
  revokeInvitation
);
router.get("/invitations", getGlobalInvitations);
export default router;
