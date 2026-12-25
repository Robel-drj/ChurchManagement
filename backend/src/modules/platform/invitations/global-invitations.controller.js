import { listGlobalInvitations } from "./global-invitations.service.js";
import { badRequest } from "../shared/controller-helpers.js";
import {
  INVITATION_STATUSES,
  cleanSearch,
  isUuid,
  paginationMeta,
  parsePagination,
} from "../shared/platform-utils.js";

export async function getGlobalInvitations(req, res, next) {
  try {
    const status = cleanSearch(req.query.status) || undefined;
    if (status && !INVITATION_STATUSES.includes(status)) {
      return badRequest(res, "Invalid invitation status filter.");
    }
    const churchId = cleanSearch(req.query.churchId) || undefined;
    if (churchId && !isUuid(churchId)) {
      return badRequest(res, "Invalid church ID filter.");
    }
    const { limit, offset } = parsePagination(req.query);
    const result = await listGlobalInvitations({
      status,
      search: cleanSearch(req.query.search) || undefined,
      churchId,
      limit,
      offset,
    });
    return res.json({
      success: true,
      data: result.invitations,
      pagination: paginationMeta({
        limit,
        offset,
        total: result.total,
        returned: result.invitations.length,
      }),
    });
  } catch (error) {
    next(error);
  }
}

