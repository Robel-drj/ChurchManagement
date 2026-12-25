import { Router } from "express";
import {
  archiveChurchHandler,
  changeChurchStatus,
  editChurch,
  getChurch,
  getChurches,
  registerChurch,
  restoreChurchHandler,
} from "./churches.controller.js";

const router = Router();
router.post("/churches", registerChurch);
router.get("/churches", getChurches);
router.get("/churches/:churchId", getChurch);
router.patch("/churches/:churchId", editChurch);
router.patch("/churches/:churchId/status", changeChurchStatus);
router.post("/churches/:churchId/archive", archiveChurchHandler);
router.post("/churches/:churchId/restore", restoreChurchHandler);
export default router;
