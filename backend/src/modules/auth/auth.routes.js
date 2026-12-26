import { Router } from "express";
import * as controller from "./auth.controller.js";
import passwordResetRoutes from "./password-reset/password-reset.routes.js";
import { authenticate } from "../../middleware/authenticate.js";
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  changePasswordSchema
} from "./auth.validation.js";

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
    next();
  };
}
router.patch(
  "/change-password",
  authenticate,
  validate(changePasswordSchema),
  controller.changePassword
);

router.post("/register", validate(registerSchema), controller.register);
router.post("/login", validate(loginSchema), controller.login);
router.post("/refresh", validate(refreshSchema), controller.refresh);
router.post("/logout", validate(refreshSchema), controller.logout);
router.get("/me", authenticate, controller.me);

// Forgot password (Stage 1: email self-reset). Mounted here so the
// paths stay /api/auth/forgot-password and /api/auth/reset-password
// and the app-wide auth rate limiter in app.js covers them.
router.use("/", passwordResetRoutes);

export default router;