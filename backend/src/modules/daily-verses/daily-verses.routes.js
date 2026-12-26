import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import {
  requireChurchPermission,
} from "../../middleware/requireChurchPermission.js";
import {
  getTodayVerse,
  getDailyVerses,
  addDailyVerse,
  editDailyVerse,
  removeDailyVerse,
} from "./daily-verses.controller.js";
import { DAILY_VERSE_PERMISSIONS } from "./daily-verses.service.js";

const router = Router();

// Daily verses, mounted in app.js under /api/churches, so the public
// paths are /api/churches/:churchId/daily-verses/...
// requireChurchPermission enforces an active church membership and
// rejects platform administrators before any permission lookup, so the
// platform super_admin cannot access a church's daily verses.

// Any active church member can view today's verse.
router.get(
  "/:churchId/daily-verses/today",
  authenticate,
  requireChurchPermission(DAILY_VERSE_PERMISSIONS.readPublished),
  getTodayVerse
);

// Church Admin and Content Creator can manage daily verses. As with
// posts, the management list is gated by the create permission.
router.get(
  "/:churchId/daily-verses",
  authenticate,
  requireChurchPermission(DAILY_VERSE_PERMISSIONS.create),
  getDailyVerses
);

router.post(
  "/:churchId/daily-verses",
  authenticate,
  requireChurchPermission(DAILY_VERSE_PERMISSIONS.create),
  addDailyVerse
);

router.put(
  "/:churchId/daily-verses/:id",
  authenticate,
  requireChurchPermission(DAILY_VERSE_PERMISSIONS.update),
  editDailyVerse
);

router.delete(
  "/:churchId/daily-verses/:id",
  authenticate,
  requireChurchPermission(DAILY_VERSE_PERMISSIONS.delete),
  removeDailyVerse
);

export default router;
