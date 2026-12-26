
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import invitationPublicRoutes from "./modules/platform/invitations/invitation.public.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import platformRoutes from "./modules/platform/platform.routes.js";
import churchRoutes from "./modules/church/church.routes.js";
import dailyVersesRoutes from "./modules/daily-verses/daily-verses.routes.js";
import passwordResetRequestsRoutes from "./modules/auth/password-reset/password-reset-requests.routes.js";
import chapaNotificationRoutes from "./modules/payments/chapa-notification.routes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { handleSantimPayWebhook } from "./modules/payments/payment.service.js";
const app = express();

// Render sits in front of this app as one proxy hop and sets
// X-Forwarded-For. Trusting exactly that one hop lets Express and
// express-rate-limit identify the real client IP (req.ip) instead of
// the proxy, and removes the ERR_ERL_UNEXPECTED_X_FORWARDED_FOR error.
app.set("trust proxy", 1);

const configuredCorsOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function validateCorsOrigin(origin, callback) {
  // Native mobile clients and server-to-server requests do not send Origin.
  if (!origin) {
    return callback(null, true);
  }

  if (configuredCorsOrigins.includes(origin)) {
    return callback(null, true);
  }

  const isLocalDevelopmentOrigin =
    process.env.NODE_ENV !== "production" &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  if (isLocalDevelopmentOrigin) {
    return callback(null, true);
  }

  return callback(new Error("This origin is not allowed by CORS."));
}

app.use(helmet());

app.use(cors({
  origin: validateCorsOrigin,
}));
app.use(
  express.json({
    limit: "2mb",
    verify: (req, res, buffer) => {
      if (req.originalUrl.startsWith("/api/payments/chapa/webhook")) {
        req.rawBody = Buffer.from(buffer);
      }
    },
  })
);

app.use("/api/churches", churchRoutes);
app.use("/api/churches", dailyVersesRoutes);
app.use("/api/churches", passwordResetRequestsRoutes);
app.use("/api/payments/chapa", chapaNotificationRoutes);
function sendSantimPayAppRedirect(res, outcome, title, subtitle) {
  const appLink = `churchmember://payment-result?outcome=${encodeURIComponent(outcome)}`;

  res.status(200).type("html").send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="0;url=${appLink}">
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 24px; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    main { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; max-width: 420px; width: 100%; text-align: center; box-sizing: border-box; }
    h2 { margin: 0 0 10px; font-size: 20px; }
    p { margin: 0 0 20px; color: #475569; line-height: 1.5; font-size: 14px; }
    a { display: inline-block; background: #4f46e5; color: #fff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 10px; }
  </style>
</head>
<body>
  <main>
    <h2>${title}</h2>
    <p>${subtitle}</p>
    <a href="${appLink}">Return to Church App</a>
  </main>
</body>
</html>`);
}

app.get("/api/payments/santimpay/return/success", (_req, res) => {
  sendSantimPayAppRedirect(
    res,
    "success",
    "Payment Completed",
    "Returning you to the Church app to confirm your receipt...",
  );
});

app.get("/api/payments/santimpay/return/failure", (_req, res) => {
  sendSantimPayAppRedirect(
    res,
    "failure",
    "Payment Not Completed",
    "Returning you to the Church app...",
  );
});

app.get("/api/payments/santimpay/return/cancel", (_req, res) => {
  sendSantimPayAppRedirect(
    res,
    "cancel",
    "Payment Cancelled",
    "Returning you to the Church app...",
  );
});


app.post("/api/payments/santimpay/webhook", async (req, res, next) => {
  try {
    console.log("SantimPay webhook received:", req.body);
    const result = await handleSantimPayWebhook(req.body || {});

    if (!result.found) {
      return res.status(404).json({
        success: false,
        message: "Payment attempt not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "SantimPay webhook processed.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
});


app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Church Management API is running.",
  });
});

const authLimiter = rateLimit({
  windowMs: 35 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Try again later.",
  },
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/invitations", invitationPublicRoutes);
// Platform administration
app.use("/api/platform", platformRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found.",
  });
});

app.use(errorHandler);

export default app;
