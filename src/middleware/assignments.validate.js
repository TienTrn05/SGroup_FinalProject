import { body, param } from "express-validator";
import { classIdRules } from "./classes.validate.js";

const assignmentFields = ["title", "description", "deadline", "maximum_score"];
const assignmentBody = () =>
  body().custom((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Body must be a JSON object");
    }
    if (Object.keys(value).some((key) => !assignmentFields.includes(key))) {
      throw new Error(`Only ${assignmentFields.join(", ")} are allowed`);
    }
    return true;
  });

const assignmentFieldRules = (optional = false) => {
  const title = body("title");
  const maximumScore = body("maximum_score");
  if (optional) {
    title.optional();
    maximumScore.optional();
  }
  return [
    title
      .isString()
      .withMessage("Title must be a string")
      .bail()
      .trim()
      .isLength({ min: 1, max: 255 })
      .withMessage("Title must contain 1 to 255 characters"),
    body("description")
      .optional({ values: "null" })
      .isString()
      .withMessage("Description must be a string or null"),
    body("deadline")
      .optional({ values: "null" })
      .isISO8601({ strict: true, strictSeparator: true })
      .withMessage("deadline must be a valid ISO 8601 date and time"),
    maximumScore
      .custom((value) =>
        (typeof value === "number" || typeof value === "string") &&
        String(value).trim() !== "",
      )
      .withMessage("maximum_score must be a positive number")
      .bail()
      .isFloat({ gt: 0, max: 999.99 })
      .withMessage("maximum_score must be greater than 0 and at most 999.99")
      .toFloat(),
  ];
};

export const assignmentIdRules = [
  param("assignmentId")
    .isInt({ min: 1, max: 2147483647 })
    .withMessage("assignmentId must be a positive PostgreSQL integer")
    .toInt(),
];

export const submissionIdRules = [
  param("submissionId")
    .isInt({ min: 1, max: 2147483647 })
    .withMessage("submissionId must be a positive PostgreSQL integer")
    .toInt(),
];

export const createAssignmentRules = [
  ...classIdRules,
  assignmentBody(),
  ...assignmentFieldRules(),
];

export const updateAssignmentRules = [
  ...assignmentIdRules,
  assignmentBody(),
  body().custom((value) => {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      !assignmentFields.some((field) => Object.hasOwn(value, field))
    ) {
      throw new Error("At least one assignment field is required");
    }
    return true;
  }),
  ...assignmentFieldRules(true),
];

const submissionFields = ["content", "repository_url"];
const submissionBody = () =>
  body().custom((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Body must be a JSON object");
    }
    if (Object.keys(value).some((key) => !submissionFields.includes(key))) {
      throw new Error(`Only ${submissionFields.join(", ")} are allowed`);
    }
    if (!submissionFields.some((field) => Object.hasOwn(value, field))) {
      throw new Error("Provide content, repository_url, or both");
    }
    return true;
  });

const submissionFieldRules = (optional = false) => {
  const content = body("content");
  const repositoryUrl = body("repository_url");
  if (optional) {
    content.optional({ values: "null" });
    repositoryUrl.optional({ values: "null" });
  }
  return [
    content.isString().withMessage("content must be a string or null"),
    repositoryUrl
      .isString()
      .withMessage("repository_url must be a string")
      .bail()
      .isLength({ max: 500 })
      .withMessage("repository_url must be at most 500 characters")
      .bail()
      .isURL({ protocols: ["http", "https"], require_protocol: true })
      .withMessage("repository_url must be a valid HTTP or HTTPS URL"),
  ];
};

export const createSubmissionRules = [
  ...assignmentIdRules,
  submissionBody(),
  ...submissionFieldRules(true),
];

export const updateSubmissionRules = [
  ...submissionIdRules,
  submissionBody(),
  ...submissionFieldRules(true),
];

export const reviewSubmissionRules = [
  ...submissionIdRules,
  body().custom((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Body must be a JSON object");
    }
    if (Object.keys(value).some((key) => !["score", "feedback"].includes(key))) {
      throw new Error("Only score and feedback are allowed");
    }
    if (!Object.hasOwn(value, "score")) {
      throw new Error("score is required");
    }
    return true;
  }),
  body("score")
    .custom((value) => typeof value === "number" || typeof value === "string")
    .withMessage("score must be a number")
    .bail()
    .isFloat({ min: 0, max: 999.99 })
    .withMessage("score must be between 0 and 999.99")
    .toFloat(),
  body("feedback")
    .optional({ values: "null" })
    .isString()
    .withMessage("feedback must be a string or null"),
];
