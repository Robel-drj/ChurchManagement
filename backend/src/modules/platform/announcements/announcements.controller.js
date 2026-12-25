import {
  archiveAnnouncement,
  createAnnouncement,
  listAnnouncements,
  listChurchPlatformAnnouncements,
} from "./announcements.service.js";
import { actor, badRequest } from "../shared/controller-helpers.js";
import {
  cleanSearch,
  isUuid,
  paginationMeta,
  parsePagination,
} from "../shared/platform-utils.js";

// Announcements -------------------------------------------------------------

export async function getAnnouncements(req, res, next) {
  try {
    const status = cleanSearch(req.query.status) || undefined;
    if (status && !["active", "archived"].includes(status)) {
      return badRequest(res, "Invalid announcement status filter.");
    }
    const { limit, offset } = parsePagination(req.query);
    const result = await listAnnouncements({
      status,
      search: cleanSearch(req.query.search) || undefined,
      limit,
      offset,
    });
    return res.json({
      success: true,
      data: result.announcements,
      pagination: paginationMeta({
        limit,
        offset,
        total: result.total,
        returned: result.announcements.length,
      }),
    });
  } catch (error) {
    next(error);
  }
}

export async function createAnnouncementHandler(req, res, next) {
  try {
    const result = await createAnnouncement(req.body || {}, actor(req));
    return res.status(201).json({
      success: true,
      message: "Announcement created successfully.",
      data: result.announcement,
      warnings: result.warnings,
    });
  } catch (error) {
    next(error);
  }
}

export async function archiveAnnouncementHandler(req, res, next) {
  try {
    const { announcementId } = req.params;
    if (!isUuid(announcementId)) {
      return badRequest(res, "Invalid announcement ID.");
    }
    const announcement = await archiveAnnouncement(announcementId, actor(req));
    return res.json({
      success: true,
      message: "Announcement archived successfully.",
      data: announcement,
    });
  } catch (error) {
    next(error);
  }
}

// Church-side read (mounted in church.routes.js behind
// authenticate + requireChurchPermission('church.dashboard.view')).
export async function getChurchPlatformAnnouncements(req, res, next) {
  try {
    const announcements = await listChurchPlatformAnnouncements(
      req.params.churchId
    );
    return res.json({ success: true, data: announcements });
  } catch (error) {
    next(error);
  }
}

