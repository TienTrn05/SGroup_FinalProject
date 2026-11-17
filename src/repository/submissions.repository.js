import { Submission } from "../entities/submission.entity.js";
import { BaseRepository } from "./base.repository.js";

export class SubmissionsRepository extends BaseRepository {
  constructor(database) {
    super(Submission, database);
  }

  findByAssignmentAndMember(assignmentId, memberId) {
    return this.repository.findOneBy({
      assignment_id: assignmentId,
      member_id: memberId,
    });
  }

  findByAssignmentId(assignmentId) {
    return this.repository.find({
      where: { assignment_id: assignmentId },
      order: { submitted_at: "DESC", id: "DESC" },
    });
  }

  findById(id) {
    return this.repository.findOneBy({ id });
  }

  async create(assignmentId, memberId, { content = null, repository_url = null }) {
    return (
      await this.insertRows({
        assignment_id: assignmentId,
        member_id: memberId,
        content,
        repository_url,
      })
    )[0];
  }

  updateSubmission(id, changes) {
    return this.updateRow(id, changes, ["content", "repository_url", "submitted_at"]);
  }

  async review(id, { score, feedback = null }, reviewerId) {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({
        score,
        feedback,
        reviewed_at: () => "CURRENT_TIMESTAMP",
        reviewed_by: reviewerId,
      })
      .where({ id })
      .returning(this.returningColumns)
      .execute();
    return this.returningRows(result)[0] || null;
  }
}

export default new SubmissionsRepository();
