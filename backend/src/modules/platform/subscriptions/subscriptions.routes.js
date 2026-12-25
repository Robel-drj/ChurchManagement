import { Router } from "express";
import {
  assignSubscriptionHandler,
  createInvoiceHandler,
  createSubscriptionPlanHandler,
  getInvoices,
  getSubscriptionPlans,
  getSubscriptions,
  updateInvoiceHandler,
  updateSubscriptionHandler,
  updateSubscriptionPlanHandler,
} from "./subscriptions.controller.js";

const router = Router();
router.get("/subscription-plans", getSubscriptionPlans);
router.post("/subscription-plans", createSubscriptionPlanHandler);
router.patch("/subscription-plans/:planId", updateSubscriptionPlanHandler);
router.get("/subscriptions", getSubscriptions);
router.post("/subscriptions", assignSubscriptionHandler);
router.patch("/subscriptions/:subscriptionId", updateSubscriptionHandler);
router.get("/subscription-invoices", getInvoices);
router.post("/subscription-invoices", createInvoiceHandler);
router.patch("/subscription-invoices/:invoiceId", updateInvoiceHandler);
router.get("/invoices", getInvoices);
router.post("/invoices", createInvoiceHandler);
router.patch("/invoices/:invoiceId", updateInvoiceHandler);
export default router;
