import { body, param } from "express-validator";

const allowedFields = [
  "name",
  "description",
  "start_date",
  "end_date",
  "mentor_id",
  "mentor_ids",
];
const bodyRule = () =>
  body().custom((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Body must be a JSON object");
    }
    if (Object.keys(value).some((key) => !allowedFields.includes(key))) {
      throw new Error(`Only ${allowedFields.join(", ")} are allowed`);
    }
    if (Object.hasOwn(value, "mentor_id") && Object.hasOwn(value, "mentor_ids")) {
      throw new Error("Send mentor_ids or mentor_id, not both");
    }
    return true;
  });

const nameRule = (optional = false) => {
  const rule = body("name");
  if (optional) rule.optional();
  return rule
    .isString()
    .withMessage("Name must be a string")
    .bail()
    .trim()
    .isLength({ min: 1, max: 255 })
    .withMessage("Name must contain 1 to 255 characters");
};

const optionalRules = () => [
  body("mentor_ids")
    .optional()
    .isArray()
    .withMessage("mentor_ids must be an array")
    .bail()
    .custom(ids => new Set(ids.map(String)).size === ids.length)
    .withMessage("mentor_ids must not contain duplicates"),
  body("mentor_ids.*")
    .custom(value => typeof value === "number" || typeof value === "string")
    .withMessage("Each mentor ID must be a number or numeric string")
    .bail()
    .isInt({ min: 1, max: 2147483647 })
    .withMessage("Each mentor ID must be a positive PostgreSQL integer")
    .toInt(),
  body("description")
    .optional({ values: "null" })
    .isString()
    .withMessage("Description must be a string or null"),
  ...["start_date", "end_date"].map((field) =>
    body(field)
      .optional({ values: "null" })
      .isString()
      .bail()
      .matches(/^\d{4}-\d{2}-\d{2}$/)
      .withMessage(`${field} must use YYYY-MM-DD`)
      .bail()
      .isISO8601({ strict: true, strictSeparator: true })
      .withMessage(`${field} must be a valid calendar date`)
      .bail()
      .custom((value) => value.slice(0, 4) !== "0000")
      .withMessage(`${field} year must be greater than zero`),
  ),
  body("mentor_id")
    .optional({ values: "null" })
    .custom(value => typeof value === "number" || typeof value === "string")
    .withMessage("mentor_id must be a number, numeric string or null")
    .bail()
    .isInt({ min: 1, max: 2147483647 })
    .withMessage("mentor_id must be a positive PostgreSQL integer or null")
    .toInt(),
];

export const classIdRules = [
  param("classId")
    .isInt({ min: 1, max: 2147483647 })
    .withMessage("classId must be a positive PostgreSQL integer")
    .toInt(),
];

export const createClassRules = [bodyRule(), nameRule(), ...optionalRules()];

export const updateClassRules = [
  ...classIdRules,
  bodyRule(),
  body().custom((value) => {
    if (!value || !allowedFields.some((field) => Object.hasOwn(value, field))) {
      throw new Error("At least one class field is required");
    }
    return true;
  }),
  nameRule(true),
  ...optionalRules(),
];
