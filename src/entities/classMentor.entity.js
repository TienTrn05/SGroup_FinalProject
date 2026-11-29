import { EntitySchema } from "typeorm";

export const ClassMentor = new EntitySchema({
  schema: "public",
  name: "ClassMentor",
  tableName: "class_mentors",
  columns: {
    class_id: { type: Number, primary: true, primaryKeyConstraintName: "pk_class_mentor" },
    mentor_id: { type: Number, primary: true, primaryKeyConstraintName: "pk_class_mentor" },
  },
  relations: {
    class: {
      type: "many-to-one", target: "Class",
      joinColumn: { name: "class_id", foreignKeyConstraintName: "fk_class_mentor_class" },
      onDelete: "CASCADE",
    },
    mentor: {
      type: "many-to-one", target: "User",
      joinColumn: { name: "mentor_id", foreignKeyConstraintName: "fk_class_mentor_user" },
      onDelete: "RESTRICT",
    },
  },
});
