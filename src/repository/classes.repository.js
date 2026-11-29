import { Class } from "../entities/class.entity.js";
import { BaseRepository } from "./base.repository.js";
import { ClassMentor } from "../entities/classMentor.entity.js";

export class ClassesRepository extends BaseRepository {
  constructor(database) {
    super(Class, database);
  }

  #query() {
    return this.repository.createQueryBuilder("classroom")
      .leftJoinAndSelect("classroom.mentors", "mentor")
      .orderBy("classroom.id", "ASC")
      .addOrderBy("mentor.mentor_id", "ASC");
  }

  #serialize(classroom) {
    if (!classroom) return null;
    const { mentors, ...fields } = classroom;
    return { ...fields, mentor_ids: mentors.map(({ mentor_id }) => mentor_id) };
  }

  async findAllForUser(user) {
    const query = this.#query();
    if (user.role !== "ADMIN") {
      // Filter access separately so the response still contains every mentor.
      query.where(`
        EXISTS (SELECT 1 FROM public.class_mentors cm
          WHERE cm.class_id = classroom.id AND cm.mentor_id = :userId)
        OR EXISTS (SELECT 1 FROM public.class_members members
          WHERE members.class_id = classroom.id AND members.member_id = :userId)
      `, { userId: user.id });
    }
    return (await query.getMany()).map(classroom => this.#serialize(classroom));
  }

  async findById(id) {
    return this.#serialize(await this.#query()
      .where("classroom.id = :id", { id }).getOne());
  }

  isMember(classId, userId) {
    return this.database
      .getRepository("ClassMember")
      .existsBy({ class_id: classId, member_id: userId });
  }

  async #replaceMentors(manager, classId, mentorIds) {
    const links = manager.getRepository(ClassMentor);
    await links.delete({ class_id: classId });
    if (mentorIds.length) {
      await links.insert(mentorIds.map(mentorId => ({ class_id: classId, mentor_id: mentorId })));
    }
  }

  async create({ name, description = null, start_date = null, end_date = null, mentor_ids = [] }) {
    return this.database.transaction(async manager => {
      const classroom = await manager.getRepository(Class).save({ name, description, start_date, end_date });
      await this.#replaceMentors(manager, classroom.id, mentor_ids);
      return new ClassesRepository(manager).findById(classroom.id);
    });
  }

  async update(id, changes) {
    return this.database.transaction(async manager => {
      const repository = manager.getRepository(Class);
      const classroom = await repository.findOne({ where: { id }, lock: { mode: "pessimistic_write" } });
      if (!classroom) return null;
      const fields = Object.fromEntries(["name", "description", "start_date", "end_date"]
        .filter(field => changes[field] !== undefined).map(field => [field, changes[field]]));
      await repository.update(id, { ...fields, updated_at: () => "CURRENT_TIMESTAMP" });
      if (changes.mentor_ids !== undefined) await this.#replaceMentors(manager, id, changes.mentor_ids);
      return new ClassesRepository(manager).findById(id);
    });
  }

  async remove(id) {
    return this.database.transaction(async manager => {
      const classroom = await new ClassesRepository(manager).findById(id);
      if (!classroom) return null;
      const result = await manager.getRepository(Class).delete({ id });
      return result.affected ? classroom : null;
    });
  }
}

export default new ClassesRepository();
