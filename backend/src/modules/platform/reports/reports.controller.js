import {
  getAuditReport,
  getChurchReport,
  getInvitationReport,
  getInvoiceReport,
  getSubscriptionReport,
} from "./reports.service.js";
import { badRequest } from "../shared/controller-helpers.js";
import {
  INVITATION_STATUSES,
  cleanSearch,
  isUuid,
  parseOptionalDate,
  toCsv,
} from "../shared/platform-utils.js";

// CSV reports ---------------------------------------------------------------

function sendCsv(res, report) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${report.filename}"`
  );
  return res.send(toCsv(report.headers, report.rows));
}

export async function downloadChurchesCsv(req, res, next) {
  try {
    const report = await getChurchReport({
      status: cleanSearch(req.query.status) || undefined,
      search: cleanSearch(req.query.search) || undefined,
      attention: cleanSearch(req.query.attention) || undefined,
    });
    return sendCsv(res, report);
  } catch (error) {
    next(error);
  }
}

export async function downloadInvitationsCsv(req, res, next) {
  try {
    const status = cleanSearch(req.query.status) || undefined;
    if (status && !INVITATION_STATUSES.includes(status)) {
      return badRequest(res, "Invalid invitation status filter.");
    }
    const churchId = cleanSearch(req.query.churchId) || undefined;
    if (churchId && !isUuid(churchId)) {
      return badRequest(res, "Invalid church ID filter.");
    }
    const report = await getInvitationReport({
      status,
      search: cleanSearch(req.query.search) || undefined,
      churchId,
    });
    return sendCsv(res, report);
  } catch (error) {
    next(error);
  }
}

export async function downloadAuditLogsCsv(req, res, next) {
  try {
    const churchId = cleanSearch(req.query.churchId) || undefined;
    if (churchId && !isUuid(churchId)) {
      return badRequest(res, "Invalid church ID filter.");
    }
    const report = await getAuditReport({
      action: cleanSearch(req.query.action) || undefined,
      search: cleanSearch(req.query.search) || undefined,
      churchId,
      dateFrom: parseOptionalDate(req.query.dateFrom, "dateFrom"),
      dateTo: parseOptionalDate(req.query.dateTo, "dateTo"),
    });
    return sendCsv(res, report);
  } catch (error) {
    next(error);
  }
}

export async function downloadSubscriptionsCsv(req, res, next) {
  try {
    const churchId = cleanSearch(req.query.churchId) || undefined;
    if (churchId && !isUuid(churchId)) {
      return badRequest(res, "Invalid church ID filter.");
    }
    const report = await getSubscriptionReport({
      status: cleanSearch(req.query.status) || undefined,
      search: cleanSearch(req.query.search) || undefined,
      churchId,
    });
    return sendCsv(res, report);
  } catch (error) {
    next(error);
  }
}

export async function downloadInvoicesCsv(req, res, next) {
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
    const report = await getInvoiceReport({
      status: cleanSearch(req.query.status) || undefined,
      search: cleanSearch(req.query.search) || undefined,
      churchId,
      subscriptionId,
    });
    return sendCsv(res, report);
  } catch (error) {
    next(error);
  }
}
