import defaultAssignmentsRepository from "../repository/assignments.repository.js";
import defaultSubmissionsRepository from "../repository/submissions.repository.js";
import defaultClassAccessService from "./classAccess.service.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../core/error.response.js";

export class AssignmentsService {
  constructor({
    assignmentsRepository = defaultAssignmentsRepository,
    submissionsRepository = defaultSubmissionsRepository,
    classAccessService = defaultClassAccessService,
  } = {}) {
    this.assignmentsRepository = assignmentsRepository;
    this.submissionsRepository = submissionsRepository;
    this.classAccessService = classAccessService;
  }

  async #findAssignment(assignmentId, user) {
    this.classAccessService.requireUser(user);
    const assignment = await this.assignmentsRepository.findById(assignmentId);
    if (!assignment) throw new NotFoundError("Assignment not found");
    return assignment;
  }

  #handleAssignmentError(error) {
    if (error.code === "23503" && error.constraint === "fk_assignment_class") {
      throw new NotFoundError("Class not found");
    }
    if (error.code === "23503") {
      throw new ConflictError("Assignment is referenced by other records");
    }
    throw error;
  }

  async getClassAssignments(classId, user) {
    await this.classAccessService.requireLessonReader(classId, user);
    return this.assignmentsRepository.findByClassId(classId);
  }

  async getAssignment(assignmentId, user) {
    const assignment = await this.#findAssignment(assignmentId, user);
    await this.classAccessService.requireLessonReader(assignment.class_id, user);
    return assignment;
  }

  async createAssignment(classId, data, user) {
    await this.classAccessService.requireClassMentor(classId, user);
    try {
      return await this.assignmentsRepository.create(classId, data);
    } catch (error) {
      this.#handleAssignmentError(error);
    }
  }

  async updateAssignment(assignmentId, changes, user) {
    const assignment = await this.#findAssignment(assignmentId, user);
    await this.classAccessService.requireClassMentor(assignment.class_id, user);
    try {
      const updated = await this.assignmentsRepository.update(assignmentId, changes);
      if (!updated) throw new NotFoundError("Assignment not found");
      return updated;
    } catch (error) {
      this.#handleAssignmentError(error);
    }
  }

  async deleteAssignment(assignmentId, user) {
    const assignment = await this.#findAssignment(assignmentId, user);
    await this.classAccessService.requireClassMentor(assignment.class_id, user);
    try {
      const deleted = await this.assignmentsRepository.remove(assignmentId);
      if (!deleted) throw new NotFoundError("Assignment not found");
      return deleted;
    } catch (error) {
      this.#handleAssignmentError(error);
    }
  }

  async getAssignmentSubmissions(assignmentId, user) {
    const assignment = await this.#findAssignment(assignmentId, user);
    await this.classAccessService.requireClassMentor(assignment.class_id, user);
    return this.submissionsRepository.findByAssignmentId(assignmentId);
  }

  async getMySubmission(assignmentId, user) {
    const assignment = await this.#findAssignment(assignmentId, user);
    await this.classAccessService.requireEnrolledMember(assignment.class_id, user);
    const submission = await this.submissionsRepository.findByAssignmentAndMember(
      assignmentId,
      user.id,
    );
    if (!submission) throw new NotFoundError("Submission not found");
    return submission;
  }

  async createSubmission(assignmentId, data, user) {
    const assignment = await this.#findAssignment(assignmentId, user);
    await this.classAccessService.requireEnrolledMember(assignment.class_id, user);
    this.#ensureBeforeDeadline(assignment);
    this.#ensureSubmissionContent(data);
    try {
      return await this.submissionsRepository.create(assignmentId, user.id, data);
    } catch (error) {
      if (error.code === "23505" && error.constraint === "uq_submission") {
        throw new ConflictError("You have already submitted this assignment");
      }
      if (error.code === "23503" && error.constraint === "fk_submission_assignment") {
        throw new NotFoundError("Assignment not found");
      }
      if (error.code === "23503" && error.constraint === "fk_submission_member") {
        throw new NotFoundError("Member account not found");
      }
      throw error;
    }
  }

  async updateMySubmission(submissionId, changes, user) {
    this.classAccessService.requireUser(user);
    const submission = await this.submissionsRepository.findById(submissionId);
    if (!submission) throw new NotFoundError("Submission not found");
    if (String(submission.member_id) !== String(user.id)) {
      throw new ForbiddenError("You can only update your own submission");
    }
    const assignment = await this.#findAssignment(submission.assignment_id, user);
    await this.classAccessService.requireEnrolledMember(assignment.class_id, user);
    if (submission.reviewed_at) {
      throw new ConflictError("A reviewed submission cannot be changed");
    }
    this.#ensureBeforeDeadline(assignment);
    const updatedValues = {
      content: changes.content === undefined ? submission.content : changes.content,
      repository_url:
        changes.repository_url === undefined
          ? submission.repository_url
          : changes.repository_url,
    };
    this.#ensureSubmissionContent(updatedValues);
    return this.submissionsRepository.updateSubmission(submissionId, {
      ...changes,
      submitted_at: new Date(),
    });
  }

  async reviewSubmission(submissionId, { score, feedback = null }, user) {
    const submission = await this.submissionsRepository.findById(submissionId);
    if (!submission) throw new NotFoundError("Submission not found");
    const assignment = await this.#findAssignment(submission.assignment_id, user);
    await this.classAccessService.requireClassMentor(assignment.class_id, user);
    if (Number(score) > Number(assignment.maximum_score)) {
      throw new BadRequestError("score cannot exceed the assignment maximum_score");
    }
    return this.submissionsRepository.review(
      submissionId,
      { score, feedback },
      user.id,
    );
  }

  #ensureBeforeDeadline(assignment) {
    if (
      assignment.deadline &&
      new Date(assignment.deadline).getTime() < Date.now()
    ) {
      throw new ConflictError("The assignment deadline has passed");
    }
  }

  #ensureSubmissionContent({ content, repository_url }) {
    if (!(content?.trim() || repository_url?.trim())) {
      throw new BadRequestError("Provide non-empty content, repository_url, or both");
    }
  }
}

export default new AssignmentsService();
