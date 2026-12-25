import { getSystemStatus } from "./system-status.service.js";

export async function getSystemStatusHandler(req, res, next) {
  try {
    const status = await getSystemStatus();
    return res.json({ success: true, data: status });
  } catch (error) {
    next(error);
  }
}

