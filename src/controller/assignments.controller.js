import defaultAssignmentsService from "../service/assignments.service.js";
import catchAsync from "../utils/catchAsync.js";
import { sendSuccess } from "../utils/responseHelper.js";

export class AssignmentsController {
  constructor(service = defaultAssignmentsService) {
    this.service = service;
    this.getClassAssignments = catchAsync(this.getClassAssignments.bind(this));
    this.getAssignment = catchAsync(this.getAssignment.bind(this));
    this.createAssignment = catchAsync(this.createAssignment.bind(this));
    this.updateAssignment = catchAsync(this.updateAssignment.bind(this));
    this.deleteAssignment = catchAsync(this.deleteAssignment.bind(this));
    this.getAssignmentSubmissions = catchAsync(
      this.getAssignmentSubmissions.bind(this),
    );
    this.getMySubmission = catchAsync(this.getMySubmission.bind(this));
    this.createSubmission = catchAsync(this.createSubmission.bind(this));
    this.updateMySubmission = catchAsync(this.updateMySubmission.bind(this));
    this.reviewSubmission = catchAsync(this.reviewSubmission.bind(this));
  }

  async getClassAssignments(req, res) {
    return sendSuccess(
      res,
      200,
      "Assignments retrieved successfully",
      await this.service.getClassAssignments(req.params.classId, req.user),
    );
  }

  async getAssignment(req, res) {
    return sendSuccess(
      res,
      200,
      "Assignment retrieved successfully",
      await this.service.getAssignment(req.params.assignmentId, req.user),
    );
  }

  async createAssignment(req, res) {
    return sendSuccess(
      res,
      201,
      "Assignment created successfully",
      await this.service.createAssignment(
        req.params.classId,
        req.body,
        req.user,
      ),
    );
  }

  async updateAssignment(req, res) {
    return sendSuccess(
      res,
      200,
      "Assignment updated successfully",
      await this.service.updateAssignment(
        req.params.assignmentId,
        req.body,
        req.user,
      ),
    );
  }

  async deleteAssignment(req, res) {
    return sendSuccess(
      res,
      200,
      "Assignment deleted successfully",
      await this.service.deleteAssignment(req.params.assignmentId, req.user),
    );
  }

  async getAssignmentSubmissions(req, res) {
    return sendSuccess(
      res,
      200,
      "Submissions retrieved successfully",
      await this.service.getAssignmentSubmissions(
        req.params.assignmentId,
        req.user,
      ),
    );
  }

  async getMySubmission(req, res) {
    return sendSuccess(
      res,
      200,
      "Submission retrieved successfully",
      await this.service.getMySubmission(req.params.assignmentId, req.user),
    );
  }

  async createSubmission(req, res) {
    return sendSuccess(
      res,
      201,
      "Submission created successfully",
      await this.service.createSubmission(
        req.params.assignmentId,
        req.body,
        req.user,
      ),
    );
  }

  async updateMySubmission(req, res) {
    return sendSuccess(
      res,
      200,
      "Submission updated successfully",
      await this.service.updateMySubmission(req.params.submissionId, req.body, req.user),
    );
  }

  async reviewSubmission(req, res) {
    return sendSuccess(
      res,
      200,
      "Submission reviewed successfully",
      await this.service.reviewSubmission(req.params.submissionId, req.body, req.user),
    );
  }
}

export default new AssignmentsController();
