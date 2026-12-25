import {
  getNeedsAttention,
  getPlatformDashboardSummary,
  getPlatformOverview,
} from "./overview.service.js";

export async function getDashboardSummary(req, res, next) {
  try {
    const summary = await getPlatformDashboardSummary();

    return res.json({
      success: true,
      data: summary,
    });
  } catch (error) {
    next(error);
  }
}

export async function getOverview(req, res, next) {
  try {
    const overview = await getPlatformOverview();
    return res.json({ success: true, data: overview });
  } catch (error) {
    next(error);
  }
}

export async function getNeedsAttentionHandler(req, res, next) {
  try {
    const limit = Math.min(
      Math.max(Number.parseInt(req.query.limit, 10) || 10, 1),
      50
    );
    const result = await getNeedsAttention({ limit });
    return res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

