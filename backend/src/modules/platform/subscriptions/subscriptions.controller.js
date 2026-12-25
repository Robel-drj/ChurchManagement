import {
  assignSubscription,
  createInvoice,
  createSubscriptionPlan,
  listInvoices,
  listSubscriptionPlans,
  listSubscriptions,
  updateInvoice,
  updateSubscription,
  updateSubscriptionPlan,
} from "./subscriptions.service.js";
import { actor, badRequest } from "../shared/controller-helpers.js";
import {
  cleanSearch,
  isUuid,
  paginationMeta,
  parsePagination,
} from "../shared/platform-utils.js";

// Subscriptions -------------------------------------------------------------

export async function getSubscriptionPlans(req, res, next) {
  try {
    const includeInactive =
      req.query.includeInactive === "true" ||
      req.query.include_inactive === "true";
    const plans = await listSubscriptionPlans({ includeInactive });
    return res.json({ success: true, data: plans });
  } catch (error) {
    next(error);
  }
}

export async function createSubscriptionPlanHandler(req, res, next) {
  try {
    const plan = await createSubscriptionPlan(req.body || {}, actor(req));
    return res.status(201).json({
      success: true,
      message: "Subscription plan created successfully.",
      data: plan,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateSubscriptionPlanHandler(req, res, next) {
  try {
    const { planId } = req.params;
    if (!isUuid(planId)) return badRequest(res, "Invalid plan ID.");
    const plan = await updateSubscriptionPlan(planId, req.body || {}, actor(req));
    return res.json({
      success: true,
      message: "Subscription plan updated successfully.",
      data: plan,
    });
  } catch (error) {
    next(error);
  }
}

export async function getSubscriptions(req, res, next) {
  try {
    const churchId = cleanSearch(req.query.churchId) || undefined;
    if (churchId && !isUuid(churchId)) {
      return badRequest(res, "Invalid church ID filter.");
    }
    const { limit, offset } = parsePagination(req.query);
    const result = await listSubscriptions({
      status: cleanSearch(req.query.status) || undefined,
      search: cleanSearch(req.query.search) || undefined,
      churchId,
      limit,
      offset,
    });
    return res.json({
      success: true,
      data: result.subscriptions,
      pagination: paginationMeta({
        limit,
        offset,
        total: result.total,
        returned: result.subscriptions.length,
      }),
    });
  } catch (error) {
    next(error);
  }
}

export async function assignSubscriptionHandler(req, res, next) {
  try {
    const subscription = await assignSubscription(req.body || {}, actor(req));
    return res.status(201).json({
      success: true,
      message: "Subscription saved successfully.",
      data: subscription,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateSubscriptionHandler(req, res, next) {
  try {
    const { subscriptionId } = req.params;
    if (!isUuid(subscriptionId)) {
      return badRequest(res, "Invalid subscription ID.");
    }
    const subscription = await updateSubscription(
      subscriptionId,
      req.body || {},
      actor(req)
    );
    return res.json({
      success: true,
      message: "Subscription updated successfully.",
      data: subscription,
    });
  } catch (error) {
    next(error);
  }
}

export async function getInvoices(req, res, next) {
  try {
    const churchId = cleanSearch(req.query.churchId) || undefined;
    const subscriptionId =
      cleanSearch(req.query.subscriptionId) || undefined;
    if (churchId && !isUuid(churchId)) {
      return badRequest(res, "Invalid church ID filter.");
    }
    if (subscriptionId && !isUuid(subscriptionId)) {
      return badRequest(res, "Invalid subscription ID filter.");
    }
    const { limit, offset } = parsePagination(req.query);
    const result = await listInvoices({
      status: cleanSearch(req.query.status) || undefined,
      search: cleanSearch(req.query.search) || undefined,
      churchId,
      subscriptionId,
      limit,
      offset,
    });
    return res.json({
      success: true,
      data: result.invoices,
      pagination: paginationMeta({
        limit,
        offset,
        total: result.total,
        returned: result.invoices.length,
      }),
    });
  } catch (error) {
    next(error);
  }
}

export async function createInvoiceHandler(req, res, next) {
  try {
    const invoice = await createInvoice(req.body || {}, actor(req));
    return res.status(201).json({
      success: true,
      message: "Invoice created successfully.",
      data: invoice,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateInvoiceHandler(req, res, next) {
  try {
    const { invoiceId } = req.params;
    if (!isUuid(invoiceId)) return badRequest(res, "Invalid invoice ID.");
    const invoice = await updateInvoice(invoiceId, req.body || {}, actor(req));
    return res.json({
      success: true,
      message: "Invoice updated successfully.",
      data: invoice,
    });
  } catch (error) {
    next(error);
  }
}

