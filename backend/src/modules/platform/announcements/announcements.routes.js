import { Router } from "express";
import {
  archiveAnnouncementHandler,
  createAnnouncementHandler,
  getAnnouncements,
} from "./announcements.controller.js";

const router = Router();
router.get("/announcements", getAnnouncements);
router.post("/announcements", createAnnouncementHandler);
router.patch(
  "/announcements/:announcementId/archive",
  archiveAnnouncementHandler
);
export default router;
