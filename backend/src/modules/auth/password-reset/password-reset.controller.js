import * as passwordResetService from "./password-reset.service.js";

export async function forgotPassword(req, res, next) {
  try {
    const result = await passwordResetService.requestPasswordReset({
      email: req.body.email,
      ipAddress: req.ip || null,
    });

    // Always the same generic answer, account or no account.
    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    return next(error);
  }
}

export async function verifyPasswordResetCode(req, res, next) {
  try {
    const result = await passwordResetService.verifyPasswordResetCode(req.body);

    return res.status(200).json({
      success: true,
      message: result.message,
      data: {
        verificationProof: result.verificationProof,
        expiresInMinutes: result.expiresInMinutes,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const result = await passwordResetService.resetPassword(req.body);

    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    return next(error);
  }
}
