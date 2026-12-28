import { Router } from "express";
import rateLimit from "express-rate-limit";

import * as controller from "./password-reset.controller.js";
import * as requestsController from "./password-reset-requests.controller.js";
import {
  forgotPasswordSchema,
  verifyPasswordResetCodeSchema,
  resetPasswordSchema,
  passwordResetRequestSchema,
} from "./password-reset.validation.js";

const router = Router();

function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: result.error.flatten().fieldErrors,
      });
    }

    req.body = result.data;
    return next();
  };
}

// Per-IP ceiling on top of the per-account limits in the service
// (60-second cooldown, 5 codes per hour). The app-wide auth limiter
// in app.js also applies to these routes.
const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many password reset requests. Try again later.",
  },
});

const resetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many password reset attempts. Try again later.",
  },
});

router.post(
  "/forgot-password",
  forgotLimiter,
  validate(forgotPasswordSchema),
  controller.forgotPassword
);

router.post(
  "/forgot-password/verify-code",
  resetLimiter,
  validate(verifyPasswordResetCodeSchema),
  controller.verifyPasswordResetCode
);

router.post(
  "/reset-password",
  resetLimiter,
  validate(resetPasswordSchema),
  controller.resetPassword
);

// Stage 2: cannot-access-email request to the church office.
// Generic answer, rate-limited like the email code request.
router.post(
  "/password-reset-requests",
  forgotLimiter,
  validate(passwordResetRequestSchema),
  requestsController.createPasswordResetRequest
);

export default router;
