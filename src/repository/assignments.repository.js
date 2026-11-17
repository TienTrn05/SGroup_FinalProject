import { Assignment } from "../entities/assignment.entity.js";
import { BaseRepository } from "./base.repository.js";

export class AssignmentsRepository extends BaseRepository {
  constructor(database) {
    super(Assignment, database);
  }

  findByClassId(classId) {
    return this.repository.find({
      where: { class_id: classId },
      order: { created_at: "DESC", id: "DESC" },
    });
  }

  findById(id) {
    return this.repository.findOneBy({ id });
  }

  async create(classId, { title, description = null, deadline = null, maximum_score }) {
    return (
      await this.insertRows({
        class_id: classId,
        title,
        description,
        deadline,
        maximum_score,
      })
    )[0];
  }

  update(id, changes) {
    return this.updateRow(id, changes, [
      "title",
      "description",
      "deadline",
      "maximum_score",
    ]);
  }

  remove(id) {
    return this.deleteRow({ id });
  }
}

export default new AssignmentsRepository();
