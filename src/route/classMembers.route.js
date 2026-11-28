import { Router } from "express";
import classMembersController from "../controller/classMembers.controller.js";
import {
  requireAuth,
  requireActiveSession,
  requireRole,
} from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { classIdRules } from "../middleware/classes.validate.js";
import {
  addClassMemberRules,
  removeClassMemberRules,
} from "../middleware/classMembers.validate.js";

const router = Router({ mergeParams: true });
router.use(requireAuth);

router.get("/", validate(classIdRules), classMembersController.getClassMembers);
router.post(
  "/",
  requireActiveSession,
  requireRole("ADMIN"),
  validate(addClassMemberRules),
  classMembersController.addClassMember,
);
router.delete(
  "/:memberId",
  requireActiveSession,
  requireRole("ADMIN"),
  validate(removeClassMemberRules),
  classMembersController.removeClassMember,
);

export default router;
