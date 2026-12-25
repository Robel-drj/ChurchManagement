import { Router } from "express";
import {
  downloadAuditLogsCsv,
  downloadChurchesCsv,
  downloadInvitationsCsv,
  downloadInvoicesCsv,
  downloadSubscriptionsCsv,
} from "./reports.controller.js";

const router = Router();
router.get("/reports/churches.csv", downloadChurchesCsv);
router.get("/reports/invitations.csv", downloadInvitationsCsv);
router.get("/reports/audit-logs.csv", downloadAuditLogsCsv);
router.get("/reports/subscriptions.csv", downloadSubscriptionsCsv);
router.get("/reports/invoices.csv", downloadInvoicesCsv);
export default router;
