import {
  getSecurityOverview,
  revokeOtherSessions,
  revokeSession,
} from "./security.service.js";
import { actor, badRequest } from "../shared/controller-helpers.js";
import { isUuid } from "../shared/platform-utils.js";

// Security ------------------------------------------------------------------

export async function getSecurityOverviewHandler(req, res, next) {
  try {
    const overview = await getSecurityOverview(req.user.id);
    return res.json({ success: true, data: overview });
  } catch (error) {
    next(error);
  }
}

export async function revokeOtherSessionsHandler(req, res, next) {
  try {
    const result = await revokeOtherSessions(req.user.id, {
      currentRefreshToken: req.body?.currentRefreshToken,
      ipAddress: req.ip || null,
    });
    return res.json({
      success: true,
      message: "Other sessions revoked successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function revokeSessionHandler(req, res, next) {
  try {
    const result = await revokeSession(req.user.id, req.params.sessionId, {
      currentRefreshToken: req.body?.currentRefreshToken,
      ipAddress: req.ip || null,
    });
    return res.json({
      success: true,
      message: "Session revoked successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

