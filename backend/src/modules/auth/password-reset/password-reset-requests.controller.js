import * as requestsService from "./password-reset-requests.service.js";

export async function createPasswordResetRequest(req, res, next) {
  try {
    const result = await requestsService.createPasswordResetRequest(req.body);

    // Always the same generic answer, match or no match.
    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listPasswordResetRequests(req, res, next) {
  try {
    const data = await requestsService.listPasswordResetRequests(
      req.params.churchId
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

export async function approvePasswordResetRequest(req, res, next) {
  try {
    const result = await requestsService.approvePasswordResetRequest({
      churchId: req.params.churchId,
      requestId: req.params.id,
      resolvedBy: req.user.id,
    });

    // temporaryPassword is shown once, here, and never stored plain.
    return res.status(200).json({
      success: true,
      message: result.message,
      data: { temporaryPassword: result.temporaryPassword },
    });
  } catch (error) {
    return next(error);
  }
}

export async function rejectPasswordResetRequest(req, res, next) {
  try {
    const result = await requestsService.rejectPasswordResetRequest({
      churchId: req.params.churchId,
      requestId: req.params.id,
      resolvedBy: req.user.id,
    });

    return res.status(200).json({ success: true, message: result.message });
  } catch (error) {
    return next(error);
  }
}
