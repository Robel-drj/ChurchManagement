import { listPlatformAuditLogs } from "./audit-logs.service.js";
import {
  paginationMeta,
  parseOptionalDate,
  parsePagination,
} from "../shared/platform-utils.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getAuditLogs(req, res, next) {
  try {
    const action =
      typeof req.query.action === "string"
        ? req.query.action.trim()
        : "";

    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : "";

    const churchId =
      typeof req.query.churchId === "string"
        ? req.query.churchId.trim()
        : "";

    if (churchId && !UUID_REGEX.test(churchId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid church ID filter.",
      });
    }

    const { limit, offset } = parsePagination(req.query);

    const result = await listPlatformAuditLogs({
      action: action || undefined,
      search: search || undefined,
      churchId: churchId || undefined,
      dateFrom: parseOptionalDate(req.query.dateFrom, "dateFrom"),
      dateTo: parseOptionalDate(req.query.dateTo, "dateTo"),
      limit,
      offset,
    });

    return res.json({
      success: true,
      data: result.logs,
      pagination: paginationMeta({
        limit,
        offset,
        total: result.total,
        returned: result.logs.length,
      }),
    });
  } catch (error) {
    next(error);
  }
}
