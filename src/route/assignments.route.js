import { Router } from "express";
import assignmentsController from "../controller/assignments.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { classIdRules } from "../middleware/classes.validate.js";
import {
  assignmentIdRules,
  createAssignmentRules,
  createSubmissionRules,
  reviewSubmissionRules,
  submissionIdRules,
  updateAssignmentRules,
  updateSubmissionRules,
} from "../middleware/assignments.validate.js";

export const classAssignmentsRouter = Router({ mergeParams: true });
classAssignmentsRouter.use(requireAuth);
classAssignmentsRouter.get(
  "/",
  validate(classIdRules),
  assignmentsController.getClassAssignments,
);
classAssignmentsRouter.post(
  "/",
  validate(createAssignmentRules),
  assignmentsController.createAssignment,
);

const router = Router();
router.use(requireAuth);
router.get(
  "/:assignmentId/submissions/me",
  validate(assignmentIdRules),
  assignmentsController.getMySubmission,
);
router.get(
  "/:assignmentId/submissions",
  validate(assignmentIdRules),
  assignmentsController.getAssignmentSubmissions,
);
router.post(
  "/:assignmentId/submissions",
  validate(createSubmissionRules),
  assignmentsController.createSubmission,
);
router.get(
  "/:assignmentId",
  validate(assignmentIdRules),
  assignmentsController.getAssignment,
);
router.patch(
  "/:assignmentId",
  validate(updateAssignmentRules),
  assignmentsController.updateAssignment,
);
router.delete(
  "/:assignmentId",
  validate(assignmentIdRules),
  assignmentsController.deleteAssignment,
);

export const submissionsRouter = Router();
submissionsRouter.use(requireAuth);
submissionsRouter.patch(
  "/:submissionId",
  validate(updateSubmissionRules),
  assignmentsController.updateMySubmission,
);
submissionsRouter.patch(
  "/:submissionId/review",
  validate(reviewSubmissionRules),
  assignmentsController.reviewSubmission,
);

export default router;
