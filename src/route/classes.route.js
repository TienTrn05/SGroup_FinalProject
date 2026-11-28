import { Router } from "express";
import classesController from "../controller/classes.controller.js";
import {
  requireAuth,
  requireActiveSession,
  requireRole,
} from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  classIdRules,
  createClassRules,
  updateClassRules,
} from "../middleware/classes.validate.js";

const router = Router();
router.use(requireAuth);

router.get("/", classesController.getAllClasses);
router.get("/:classId", validate(classIdRules), classesController.getClassById);
router.post(
  "/",
  requireActiveSession,
  requireRole("ADMIN"),
  validate(createClassRules),
  classesController.createClass,
);
router.patch(
  "/:classId",
  requireActiveSession,
  requireRole("ADMIN"),
  validate(updateClassRules),
  classesController.updateClass,
);
router.delete(
  "/:classId",
  requireActiveSession,
  requireRole("ADMIN"),
  validate(classIdRules),
  classesController.deleteClass,
);

export default router;
