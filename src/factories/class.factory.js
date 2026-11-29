import { Class } from "../entities/class.entity.js";
import { BaseFactory } from "./base.factory.js";
import { ClassesRepository } from "../repository/classes.repository.js";

export class ClassFactory extends BaseFactory {
  constructor(database) {
    super(Class, database);
  }

  definition(sequence) {
    return {
      name: `Sample class ${sequence}`,
      description: "Sample class for learning and testing.",
      start_date: null,
      end_date: null,
      mentor_ids: [],
    };
  }

  async build(overrides = {}) {
    const data = await super.build(overrides);
    const ids = data.mentor_ids;
    const validIds = Array.isArray(ids)
      && ids.every(id => Number.isInteger(id) && id >= 1 && id <= 2147483647);
    if (!validIds || new Set(ids).size !== ids.length) {
      throw new TypeError("ClassFactory requires unique positive integer mentor_ids");
    }
    return data;
  }

  async create(overrides = {}) {
    return new ClassesRepository(this.database).create(await this.build(overrides));
  }

  async createMany(count, overrides = {}) {
    const rows = await this.buildMany(count, overrides);
    return this.database.transaction(async manager => {
      const repository = new ClassesRepository(manager);
      const classes = [];
      for (const row of rows) classes.push(await repository.create(row));
      return classes;
    });
  }
}
